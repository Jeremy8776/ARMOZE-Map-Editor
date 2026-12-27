/**
 * Extractor IPC. Runs the bundled PowerShell extractor and streams its output
 * to the renderer.
 *
 * Invariants: only the tools shipped with the app are ever run, and the child
 * process can never wait for keyboard input.
 */
const path = require('path');
const fs = require('fs/promises');
const { spawn } = require('child_process');
const { getBundledToolsDir } = require('./extractor-runtime');

const EXTRACTOR_ACTIONS = new Set(['Search', 'BulkAll', 'BulkTextures', 'BulkExtension']);
const EXTRACTOR_FORMATS = new Set(['png', 'tif', 'tga', 'dds', 'raw']);

function normalizeOptionalString(value, maxLength = 4096) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (trimmed.length > maxLength) throw new Error('Input is too long.');
    return trimmed;
}

async function validateExtractorDirectory(candidatePath, label, { mustExist = true } = {}) {
    if (!candidatePath) {
        return;
    }

    if (!path.isAbsolute(candidatePath)) {
        throw new Error(`${label} must be an absolute path.`);
    }

    const normalized = path.normalize(candidatePath);
    if (normalized.includes('\0')) {
        throw new Error(`${label} contains invalid characters.`);
    }

    if (mustExist) {
        const stat = await fs.stat(normalized).catch(() => null);
        if (!stat?.isDirectory()) {
            throw new Error(`${label} does not exist.`);
        }
    }
}

function buildExtractorSpawnOptions(options, toolsDir) {
    const action = normalizeOptionalString(options.action, 32) || 'Search';
    const format = normalizeOptionalString(options.format, 16) || 'png';
    const searchTerm = normalizeOptionalString(options.searchTerm, 512);
    const filterExtension = normalizeOptionalString(options.filterExtension, 32);
    const scanDir = normalizeOptionalString(options.scanDir);
    const outputDir = normalizeOptionalString(options.outputDir);
    const gameDir = normalizeOptionalString(options.gameDir);

    if (!EXTRACTOR_ACTIONS.has(action)) {
        throw new Error(`Unsupported extractor action: ${action}`);
    }

    if (!EXTRACTOR_FORMATS.has(format)) {
        throw new Error(`Unsupported extractor format: ${format}`);
    }

    if (action === 'Search' && !searchTerm) {
        throw new Error('A search term is required.');
    }

    if (action === 'BulkExtension' && !filterExtension) {
        throw new Error('A filter extension is required.');
    }

    // Always the bundled tools. The script imports a PowerShell module from
    // this folder, so a caller-supplied path would run arbitrary code.
    const scriptPath = path.join(toolsDir, 'ExtractTexture.ps1');

    // -NonInteractive makes a stray Read-Host fail instead of waiting forever
    // on a hidden console.
    const args = [
        '-NoProfile', '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', scriptPath,
        '-Action', action,
        '-Format', format,
        '-ToolsDir', toolsDir,
        '-OpenFolder', '0'
    ];

    if (searchTerm) {
        args.push('-ResourcePath', searchTerm);
    }
    if (scanDir) {
        args.push('-ScanDir', scanDir);
    }
    if (outputDir) {
        args.push('-OutputDir', outputDir);
    }
    if (gameDir) {
        args.push('-GameDir', gameDir);
    }
    if (filterExtension) {
        args.push('-FilterExtension', filterExtension);
    }

    return {
        command: 'powershell.exe',
        args
    };
}

function registerExtractorIpc({ app, ipcMain, logger, appDir }) {
    const toolsDir = getBundledToolsDir({
        isPackaged: app.isPackaged,
        resourcesPath: process.resourcesPath,
        appDir
    });
    let activeExtractorChild = null;

    // IPC handler for the bundled extractor workflow
    ipcMain.handle('execute-extractor', async (event, options) => {
        logger.info('extractor', 'Extraction requested', {
            action: options?.action,
            format: options?.format,
            searchTerm: options?.searchTerm,
            filterExtension: options?.filterExtension,
            scanDir: options?.scanDir,
            outputDir: options?.outputDir,
            gameDir: options?.gameDir
        });
        return new Promise((resolve, reject) => {
            Promise.all([
                validateExtractorDirectory(options?.scanDir, 'Scan directory'),
                validateExtractorDirectory(options?.gameDir, 'Game directory'),
                validateExtractorDirectory(options?.outputDir, 'Output directory', { mustExist: false })
            ]).then(() => {
            if (activeExtractorChild) {
                try { activeExtractorChild.kill(); } catch (e) {
                    logger.warn('extractor', 'Failed to terminate previous extractor process', e);
                }
            }

            let spawnOptions;
            try {
                spawnOptions = buildExtractorSpawnOptions(options, toolsDir);
            } catch (err) {
                logger.error('extractor', 'Rejected extractor options', err);
                reject(err);
                return;
            }

            logger.debug('extractor', 'Spawning extractor process', { command: spawnOptions.command });

            const child = spawn(spawnOptions.command, spawnOptions.args, {
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: { ...process.env, FORCE_COLOR: '1' }
            });

            activeExtractorChild = child;
            let stdout = '';
            let stderr = '';

            child.stdout.on('data', (data) => {
                const str = data.toString();
                stdout += str;
                event.sender.send('command-output', { type: 'stdout', data: str });
            });

            child.stderr.on('data', (data) => {
                const str = data.toString();
                stderr += str;
                event.sender.send('command-output', { type: 'stderr', data: str });
            });

            child.on('close', (code) => {
                if (activeExtractorChild === child) activeExtractorChild = null;
                if (code === 0) {
                    logger.info('extractor', 'Extractor process exited', { code, stdoutBytes: stdout.length, stderrBytes: stderr.length });
                    if (stderr) {
                        logger.debug('extractor', 'Extractor succeeded with stderr output', { stderr: stderr.slice(-4000) });
                    }
                    resolve({ stdout, stderr });
                } else {
                    logger.error('extractor', 'Extractor process failed', {
                        code,
                        hexCode: code !== null ? `0x${(code >>> 0).toString(16)}` : null,
                        command: spawnOptions.command,
                        stderr: stderr.slice(-4000),
                        stdoutTail: stdout.slice(-2000)
                    });
                    reject(new Error(`Exit code ${code}`));
                }
            });

            child.on('error', (err) => {
                if (activeExtractorChild === child) activeExtractorChild = null;
                logger.error('extractor', 'Extractor process error', err);
                reject(err);
            });
            }).catch(reject);
        });
    });
}

module.exports = { buildExtractorSpawnOptions, registerExtractorIpc };
