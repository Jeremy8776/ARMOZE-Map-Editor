/**
 * Workbench compile check: compiles an addon in a windowless Workbench and
 * reads the result from its log.
 *
 * Invariants:
 * - "Pass" needs proof that both script modules loaded. Workbench exits with 0
 *   even when a plugin script fails, so the exit code decides nothing.
 * - One script error makes unrelated game files report errors too, so errors
 *   in the addon's own files are listed and the others are only counted.
 * - Only the process started here is ever stopped.
 */
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const { spawn, execFile } = require('child_process');

const WORKBENCH_EXE = 'ArmaReforgerWorkbenchSteamDiag.exe';
const TIMEOUT_MS = 120000;

const run = (command, args) => new Promise(resolve => {
    execFile(command, args, { windowsHide: true }, (error, stdout) => resolve(error ? '' : String(stdout)));
});
const isDirectory = (dir) => fs.stat(dir).then(stat => stat.isDirectory(), () => false);
const isFile = (file) => fs.stat(file).then(stat => stat.isFile(), () => false);

/** Library folders named in Steam's libraryfolders.vdf. */
function parseSteamLibraries(vdf) {
    return [...String(vdf).matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)].map(match => match[1].replace(/\\\\/g, '\\'));
}

async function findInstall() {
    const registry = await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
    const steam = /SteamPath\s+REG_SZ\s+(.+)/.exec(registry)?.[1].trim();
    const roots = [steam, 'C:\\Program Files (x86)\\Steam'].filter(Boolean);
    const vdf = steam ? await fs.readFile(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8').catch(() => '') : '';
    const common = [...new Set([...roots, ...parseSteamLibraries(vdf)].map(root => path.join(root, 'steamapps', 'common')))];

    let exe = null;
    let gameAddons = null;
    for (const dir of common) {
        const candidate = path.join(dir, 'Arma Reforger Tools', 'Workbench', WORKBENCH_EXE);
        if (!exe && await isFile(candidate)) exe = candidate;
        const addons = path.join(dir, 'Arma Reforger', 'addons');
        if (!gameAddons && await isDirectory(addons)) gameAddons = addons;
    }
    return { exe, gameAddons };
}

/**
 * @param {string} log          console.log text
 * @param {string[]} modFiles   script paths inside the addon, relative to it
 * @returns {{status: 'pass'|'fail'|'unknown', errors: string[], otherErrors: number}}
 */
function readCompileResult(log, modFiles) {
    const key = (file) => file.replace(/\\/g, '/').toLowerCase();
    const own = new Set(modFiles.map(key));
    const errors = new Set();
    let otherErrors = 0;
    for (const line of String(log).split(/\r?\n/)) {
        const match = /SCRIPT\s+\(E\):\s*(?:@"([^"]+),(\d+)":\s*)?(.*)$/.exec(line);
        if (!match) continue;
        if (match[1] && own.has(key(match[1]))) errors.add(`${match[1]}, line ${match[2]}: ${match[3]}`);
        else otherErrors++;
    }
    const loaded = (name) => new RegExp(`Module: ${name}; loaded`).test(log);
    const failed = errors.size > 0 || /Can't compile "\w+" script module/.test(log);
    const status = failed ? 'fail' : loaded('Game') && loaded('WorkbenchGame') ? 'pass' : 'unknown';
    return { status, errors: [...errors], otherErrors };
}

async function listFiles(dir, base = dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const nested = await Promise.all(entries.map(entry => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
    }));
    return nested.flat();
}

/** Run Workbench until it exits or the time is up. @returns {Promise<boolean>} true when it exited */
function runWorkbench(exe, args) {
    return new Promise((resolve, reject) => {
        const child = spawn(exe, args, { cwd: path.dirname(exe), windowsHide: true, stdio: 'ignore' });
        let timedOut = false;
        const timer = setTimeout(() => { timedOut = true; child.kill(); }, TIMEOUT_MS);
        child.on('error', error => { clearTimeout(timer); reject(error); });
        child.on('exit', () => { clearTimeout(timer); resolve(!timedOut); });
    });
}

/** @param {{dir: string, gproj: string, documentsDir: string}} addon  a folder already validated by mod-target.js */
async function checkAddon({ dir, gproj, documentsDir }) {
    const { exe, gameAddons } = await findInstall();
    if (!exe || !gameAddons) {
        return { status: 'unknown', reason: 'Arma Reforger and Arma Reforger Tools were not found in your Steam libraries.' };
    }
    // Two Workbenches on one addon would both write its resource database.
    if ((await run('tasklist', ['/FI', `IMAGENAME eq ${WORKBENCH_EXE}`, '/NH'])).includes(WORKBENCH_EXE.slice(0, 20))) {
        return { status: 'unknown', reason: 'Workbench is already open. Close it and try again, or compile there.' };
    }

    // Other mods this addon may depend on: its neighbours and the default folders.
    const games = path.join(documentsDir, 'My Games');
    const candidates = [
        gameAddons, path.dirname(dir),
        path.join(games, 'ArmaReforgerWorkbench', 'addons'), path.join(games, 'ArmaReforger', 'addons')
    ];
    const addonDirs = [];
    for (const candidate of candidates) {
        if (!addonDirs.includes(candidate) && await isDirectory(candidate)) addonDirs.push(candidate);
    }
    if (addonDirs.some(candidate => candidate.includes(','))) {
        return { status: 'unknown', reason: 'Workbench cannot use an addon folder with a comma in its path.' };
    }

    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'armoze-check-'));
    try {
        const finished = await runWorkbench(exe, [
            '-gproj', gproj, '-addonsDir', addonDirs.join(','), '-profile', profile,
            '-wbsilent', '-noThrow', '-exitAfterInit'
        ]);
        if (!finished) return { status: 'unknown', reason: 'Workbench did not finish within two minutes.' };

        const logFile = (await listFiles(profile)).find(file => path.basename(file) === 'console.log');
        const log = logFile ? await fs.readFile(path.join(profile, logFile), 'utf8') : '';
        const scripts = (await listFiles(path.join(dir, 'Scripts'), dir)).filter(file => /\.c$/i.test(file));
        const result = readCompileResult(log, scripts);
        if (result.status === 'unknown') {
            result.reason = 'Workbench stopped before it compiled the scripts. A mod that this one depends on may be missing.';
        }
        return result;
    } finally {
        await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    }
}

module.exports = { checkAddon, parseSteamLibraries, readCompileResult };
