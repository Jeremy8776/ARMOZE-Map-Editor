/**
 * Mod target: writes exported scripts into the addon folder the user picked.
 *
 * Invariants:
 * - The folder always comes from the main process (its own dialog or its own
 *   settings file), never from the renderer, and is checked before every use.
 * - Only the fixed files below are ever written, and never through a link
 *   that leads outside the addon.
 * - A file that ARMOZE did not write, or that was edited afterwards, is only
 *   replaced when the user approved that exact content being lost.
 */
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const { assertLocalDirectory, writeFileSafely } = require('./file-ipc');

const MOD_FILES = {
    game: path.join('Scripts', 'Game', 'SCR_ZoneManagerComponent.c'),
    workbench: path.join('Scripts', 'WorkbenchGame', 'ARMOZE_ImportZonesPlugin.c'),
    reader: path.join('Scripts', 'WorkbenchGame', 'ARMOZE_ReadZonesPlugin.c')
};
const STAMP = /^\/\/ Written by ARMOZE\. Checksum ([0-9a-f]{40})\. Changes made here are lost on the next export\.\n/;
const MAX_SCRIPT_LENGTH = 32 * 1024 * 1024;
// Written by the reader plugin to $profile: (js/services/workbench-reader-template.js).
const WORLD_ZONES_FILE = path.join('My Games', 'ArmaReforgerWorkbench', 'profile', 'ARMOZE_WorldZones.json');

const sha1 = (text) => crypto.createHash('sha1').update(text, 'utf8').digest('hex');
// Git may change line endings. That is not an edit.
const normalise = (text) => text.replace(/\r\n/g, '\n');

function stampScript(script) {
    const body = normalise(script);
    return `// Written by ARMOZE. Checksum ${sha1(body)}. Changes made here are lost on the next export.\n${body}`;
}

/** True only for a file exactly as ARMOZE wrote it. */
function isUntouchedExport(text) {
    const body = normalise(text);
    const stamp = STAMP.exec(body);
    return !!stamp && sha1(body.slice(stamp[0].length)) === stamp[1];
}

/** @returns {Promise<{dir: string, gproj: string}>} the real addon folder and its project file */
async function assertAddonDirectory(candidate) {
    const dir = await fs.realpath(await assertLocalDirectory(candidate));
    await assertLocalDirectory(dir);
    const names = (await fs.readdir(dir)).map(name => name.toLowerCase());
    const gproj = names.includes('addon.gproj') ? 'addon.gproj' : names.find(name => name.endsWith('.gproj'));
    if (!gproj) throw new Error('That is not an addon folder. Choose the folder that holds the .gproj file.');
    if (names.some(name => name.endsWith('.pak'))) {
        throw new Error('That addon is packed. Choose the source folder of your own mod.');
    }
    return { dir, gproj: path.join(dir, gproj) };
}

/** Full path of a target file, refusing links that lead out of the addon. */
async function resolveInside(dir, relative) {
    let current = dir;
    for (const part of relative.split(path.sep)) {
        current = path.join(current, part);
        const real = await fs.realpath(current).catch(error => {
            if (error.code === 'ENOENT') return null;
            throw error;
        });
        if (!real) break;
        const inside = path.relative(dir, real);
        if (inside.startsWith('..') || path.isAbsolute(inside)) {
            throw new Error(`${relative} leads outside the addon folder.`);
        }
    }
    return path.join(dir, relative);
}

/**
 * What writing one script would do. Writes nothing.
 * @returns {Promise<{file: string, content: string, changed: boolean, conflict: Object|null}>}
 */
async function planScript(dir, relative, script, approved) {
    if (typeof script !== 'string' || !script || script.length > MAX_SCRIPT_LENGTH) {
        throw new Error('The exported script is missing or too large.');
    }
    const file = await resolveInside(dir, relative);
    const existing = await fs.readFile(file, 'utf8').catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
    });
    const content = stampScript(script);
    const isOurs = existing === null || isUntouchedExport(existing) || approved?.[relative] === sha1(existing);
    return {
        file,
        content,
        changed: existing === null || normalise(existing) !== content,
        conflict: isOurs ? null : { file: relative, checksum: sha1(existing), edited: STAMP.test(normalise(existing)) }
    };
}

/**
 * Write the scripts, or report which existing files need approval first. In
 * that case nothing is written.
 * @param {Object} scripts   script text for any of the MOD_FILES keys
 * @param {Object} approved  relative path -> checksum of the content the user agreed to replace
 */
async function sendScripts(candidate, scripts, approved = {}) {
    const { dir } = await assertAddonDirectory(candidate);
    const wanted = Object.entries(MOD_FILES).filter(([key]) => scripts && Object.hasOwn(scripts, key));
    if (!wanted.length) throw new Error('There is nothing to send.');
    const jobs = [];
    for (const [key, relative] of wanted) jobs.push(await planScript(dir, relative, scripts[key], approved));
    const conflicts = jobs.map(job => job.conflict).filter(Boolean);
    if (conflicts.length) return { sent: false, conflicts };

    for (const { file, content } of jobs) {
        await fs.mkdir(path.dirname(file), { recursive: true });
        await writeFileSafely(file, content);
    }
    return { sent: true, files: wanted.map(([, relative]) => relative) };
}

async function readSavedTarget(settingsFile) {
    try {
        const saved = JSON.parse(await fs.readFile(settingsFile, 'utf8'));
        return typeof saved?.addonDir === 'string' ? saved.addonDir : null;
    } catch {
        return null;
    }
}

/** The last world the reader plugin wrote. @returns {Promise<{text: string|null, modified?: number}>} */
async function readWorldZones(documentsDir) {
    const file = path.join(documentsDir, WORLD_ZONES_FILE);
    try {
        const { size, mtimeMs } = await fs.stat(file);
        if (size > MAX_SCRIPT_LENGTH) throw new Error('The file from Workbench is too large.');
        return { text: await fs.readFile(file, 'utf8'), modified: mtimeMs };
    } catch (error) {
        if (error.code === 'ENOENT') return { text: null };
        throw error;
    }
}

function registerModTargetIpc({ app, ipcMain, dialog, logger, checkAddon, sendOverlay }) {
    const settingsFile = path.join(app.getPath('userData'), 'mod-target.json');
    let checking = false;

    const requireTarget = async () => {
        const saved = await readSavedTarget(settingsFile);
        if (!saved) throw new Error('Choose your mod folder first.');
        return saved;
    };

    ipcMain.handle('mod-target-get', () => readSavedTarget(settingsFile));

    // Errors are returned, not thrown: Electron adds its own text to a
    // rejected call, and these messages are shown to the user.
    const reply = (task) => async (event, payload) => {
        try {
            return { ok: true, ...await task(payload) };
        } catch (error) {
            logger.warn('mod-target', error.message);
            return { ok: false, error: error.message };
        }
    };

    ipcMain.handle('mod-target-choose', reply(async () => {
        const result = await dialog.showOpenDialog({ title: 'Choose your mod folder', properties: ['openDirectory'] });
        if (result.canceled || !result.filePaths[0]) return { dir: await readSavedTarget(settingsFile) };
        const { dir } = await assertAddonDirectory(result.filePaths[0]);
        await writeFileSafely(settingsFile, JSON.stringify({ addonDir: dir }));
        return { dir };
    }));

    ipcMain.handle('mod-target-send', reply(async (payload) => {
        const result = await sendScripts(await requireTarget(), payload?.scripts, payload?.approved);
        logger.info('mod-target', result.sent ? 'Scripts sent to mod' : 'Existing files need approval', result);
        return result;
    }));

    ipcMain.handle('mod-target-send-overlay', reply(async (payload) => {
        const result = await sendOverlay(await requireTarget(), payload);
        logger.info('mod-target', result.sent ? 'Overlay sent to mod' : 'Existing files need approval', result);
        return result;
    }));

    ipcMain.handle('mod-target-read-zones', reply(() => readWorldZones(app.getPath('documents'))));

    ipcMain.handle('mod-target-check', reply(async () => {
        if (checking) throw new Error('A compile check is already running.');
        checking = true;
        try {
            const check = await checkAddon({
                ...await assertAddonDirectory(await requireTarget()),
                documentsDir: app.getPath('documents')
            });
            logger.info('mod-target', 'Compile check finished', check);
            return check;
        } finally {
            checking = false;
        }
    }));
}

module.exports = { MOD_FILES, WORLD_ZONES_FILE, assertAddonDirectory, isUntouchedExport, planScript, readWorldZones, registerModTargetIpc, resolveInside, sendScripts, stampScript };
