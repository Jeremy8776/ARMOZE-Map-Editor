const { app, ipcMain, dialog, clipboard, shell, net } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');
const packageMetadata = require('./package.json');
const { registerExtractorIpc } = require('./extractor-ipc');
const { createEditorWindow, getEditorWindow, registerWindowIpc, hardenWebContents } = require('./editor-window');
const { registerFileIpc } = require('./file-ipc');
const { registerModTargetIpc } = require('./mod-target');
const { sendOverlay } = require('./mod-overlay');
const { checkAddon } = require('./workbench-check');
const { createAppLogger, installConsoleCapture } = require('./app-logger');
const { registerDesktopIntegrations } = require('./desktop-integrations');

// Persistent diagnostics: main-process lifecycle, renderer errors
// forwarded over IPC, and extractor runs. Logs live in userData/logs.
const logger = createAppLogger({
    logDir: path.join(app.getPath('userData'), 'logs')
});
installConsoleCapture(logger);

process.on('uncaughtException', (error) => {
    logger.error('main', 'Uncaught exception', error);
});
process.on('unhandledRejection', (reason) => {
    logger.error('main', 'Unhandled rejection', reason instanceof Error ? reason : String(reason));
});

// Renderer diagnostics (window.onerror / unhandledrejection via preload)
ipcMain.on('renderer-log', (event, payload) => {
    const level = ['debug', 'info', 'warn', 'error'].includes(payload?.level) ? payload.level : 'info';
    const error = payload?.error;
    logger[level]('renderer', payload?.message || '(no message)', error);
});

// Lets users attach the log file to a bug report
ipcMain.handle('open-logs-folder', () => {
    shell.openPath(logger.getDirectory());
});

hardenWebContents({ app, shell, getGitHubRepositoryPath });
registerWindowIpc({ ipcMain });
registerFileIpc({ ipcMain, dialog, shell });
registerExtractorIpc({ app, ipcMain, logger, appDir: __dirname });
registerModTargetIpc({ app, ipcMain, dialog, logger, checkAddon, sendOverlay });

app.whenReady().then(() => {
    app.setAppUserModelId('com.armoze.editor');
    logger.info('main', 'Application starting', { version: packageMetadata.version, electron: process.versions.electron });
    createEditorWindow();

    app.on('activate', function () {
        if (!getEditorWindow()) createEditorWindow();
    });
});

app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
});

const MAP_ASSET_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff', '.dds', '.svg']);
const MAP_ASSET_MIME_EXTENSIONS = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'image/tiff': '.tif',
    'image/svg+xml': '.svg'
};

function getGitHubRepositoryPath() {
    const repository = packageMetadata.repository;
    const rawUrl = typeof repository === 'string' ? repository : repository?.url;
    if (!rawUrl) {
        throw new Error('Missing package repository metadata.');
    }

    const normalized = rawUrl
        .replace(/^git\+/, '')
        .replace(/\.git$/i, '');
    const match = normalized.match(/github\.com[:/](.+?)\/(.+)$/i);
    if (!match) {
        throw new Error('Repository metadata must point to GitHub.');
    }

    return `${match[1]}/${match[2]}`;
}

function isSafeGitHubReleaseUrl(url, repositoryPath) {
    if (typeof url !== 'string' || !url.trim()) {
        return false;
    }

    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') {
            return false;
        }

        return parsed.pathname.startsWith(`/${repositoryPath}/releases/`);
    } catch {
        return false;
    }
}

function getMapsDir() {
    // Bundled Maps shipped inside the install dir (catalog.json + any
    // legacy bundled assets — none for v1.6.2 onward).
    return path.join(__dirname, 'Maps');
}

function getUserMapsDir() {
    // Where catalog-installed maps live. Survives app updates and
    // sits in the user's APPDATA so we don't need write access to
    // Program Files.
    return path.join(app.getPath('userData'), 'Maps');
}

async function ensureUserMapsDir() {
    const dir = getUserMapsDir();
    await fs.mkdir(dir, { recursive: true });
    return dir;
}

function resolveMapAssetPath(fileName) {
    // Prefer the user-installed copy, fall back to the bundled copy.
    // Returns { absPath, source } | null.
    const userPath = path.join(getUserMapsDir(), fileName);
    const bundledPath = path.join(getMapsDir(), fileName);
    return { userPath, bundledPath };
}

function getMapAssetFileUrl(fileName) {
    return pathToFileURL(path.join(getMapsDir(), fileName)).toString();
}

function getCatalogPath() {
    return path.join(getMapsDir(), 'catalog.json');
}

function normalizeOptionalString(value, maxLength = 4096) {
    if (typeof value !== 'string') {
        return '';
    }

    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
        throw new Error('Input is too long.');
    }

    return trimmed;
}

function sanitizeMapAssetFileName(fileName, fallbackExtension = '.png') {
    const rawName = path.basename(normalizeOptionalString(fileName, 260) || 'Imported Map');
    const currentExtension = path.extname(rawName).toLowerCase();
    const safeFallbackExtension = MAP_ASSET_EXTENSIONS.has(fallbackExtension) ? fallbackExtension : '.png';
    const extension = MAP_ASSET_EXTENSIONS.has(currentExtension) ? currentExtension : safeFallbackExtension;
    const safeName = path.basename(rawName, currentExtension)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'Imported Map';
    return `${safeName}${extension}`;
}

async function getAvailableMapAssetPath(mapsDir, preferredFileName) {
    const parsed = path.parse(preferredFileName);
    let candidateName = preferredFileName;
    let candidatePath = path.join(mapsDir, candidateName);
    let suffix = 2;

    while (await fs.stat(candidatePath).then(() => true).catch(() => false)) {
        candidateName = `${parsed.name} ${suffix}${parsed.ext}`;
        candidatePath = path.join(mapsDir, candidateName);
        suffix++;
    }

    return { candidateName, candidatePath };
}

function mapAssetFriendlyName(fileName) {
    return path.basename(fileName, path.extname(fileName))
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase());
}

function parseImageDataUrl(dataUrl) {
    const normalized = normalizeOptionalString(dataUrl, 80 * 1024 * 1024);
    const match = normalized.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) {
        throw new Error('Expected a base64 image data URL.');
    }

    const mimeType = match[1].toLowerCase();
    const fallbackExtension = MAP_ASSET_MIME_EXTENSIONS[mimeType];
    if (!fallbackExtension) {
        throw new Error(`Unsupported map image type: ${mimeType}`);
    }

    return {
        buffer: Buffer.from(match[2].replace(/\s/g, ''), 'base64'),
        fallbackExtension
    };
}

// IPC Handler for folder selection
ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openDirectory']
    });
    if (result.canceled) {
        return null;
    } else {
        return result.filePaths[0];
    }
});

// IPC Handler for getting default downloads path
ipcMain.handle('get-downloads-path', () => {
    return app.getPath('downloads');
});

ipcMain.handle('write-clipboard', (event, text) => {
    clipboard.writeText(text);
    return true;
});

async function readMapsFromDir(dir) {
    try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        return entries
            .filter(entry => entry.isFile())
            .map(entry => entry.name)
            .filter(name => /\.(png|jpe?g|webp|tif|tiff|dds|svg)$/i.test(name));
    } catch {
        return [];
    }
}

ipcMain.handle('list-map-assets', async () => {
    try {
        await ensureUserMapsDir();
        const [bundled, userInstalled] = await Promise.all([
            readMapsFromDir(getMapsDir()),
            readMapsFromDir(getUserMapsDir())
        ]);

        // Union, prefer userInstalled (catalog downloads override any bundled
        // copy of the same filename, so re-downloading replaces cleanly).
        const seen = new Set();
        const ordered = [];
        for (const name of userInstalled) { seen.add(name); ordered.push({ name, source: 'user' }); }
        for (const name of bundled) { if (!seen.has(name)) ordered.push({ name, source: 'bundled' }); }
        ordered.sort((a, b) => a.name.localeCompare(b.name));

        return ordered.map(({ name, source }) => ({
            file: name,
            source,
            url: pathToFileURL(path.join(source === 'user' ? getUserMapsDir() : getMapsDir(), name)).toString(),
            name: path.basename(name, path.extname(name))
                .replace(/[_-]+/g, ' ')
                .replace(/\b\w/g, c => c.toUpperCase())
        }));
    } catch (err) {
        console.error('List Map Assets Error:', err);
        return [];
    }
});

ipcMain.handle('get-map-asset-url', async (event, fileName) => {
    const normalizedFileName = normalizeOptionalString(fileName, 260);
    if (!normalizedFileName) {
        throw new Error('A map asset filename is required.');
    }

    // Look in user-installed first, then bundled. Reject any path traversal.
    const { userPath, bundledPath } = resolveMapAssetPath(normalizedFileName);
    for (const candidate of [userPath, bundledPath]) {
        const baseDir = candidate === userPath ? getUserMapsDir() : getMapsDir();
        const resolvedPath = path.resolve(baseDir, normalizedFileName);
        const relativePath = path.relative(baseDir, resolvedPath);
        if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
            continue;
        }
        const stat = await fs.stat(resolvedPath).catch(() => null);
        if (stat?.isFile()) {
            return pathToFileURL(resolvedPath).toString();
        }
    }
    throw new Error(`Map asset not found: ${normalizedFileName}`);
});

ipcMain.handle('get-map-catalog', async () => {
    try {
        const text = await fs.readFile(getCatalogPath(), 'utf8');
        return JSON.parse(text);
    } catch (err) {
        console.error('Catalog read failed:', err);
        return { schemaVersion: 1, maps: [] };
    }
});

ipcMain.handle('list-installed-catalog-maps', async () => {
    await ensureUserMapsDir();
    const userInstalled = await readMapsFromDir(getUserMapsDir());
    return userInstalled;
});

ipcMain.handle('delete-catalog-map', async (event, fileName) => {
    const normalizedFileName = normalizeOptionalString(fileName, 260);
    if (!normalizedFileName) throw new Error('Filename required.');
    const baseDir = getUserMapsDir();
    const resolvedPath = path.resolve(baseDir, normalizedFileName);
    const relativePath = path.relative(baseDir, resolvedPath);
    if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        throw new Error('Invalid map asset path.');
    }
    await fs.unlink(resolvedPath).catch((err) => {
        if (err?.code !== 'ENOENT') throw err;
    });
    return true;
});

// Streams a map download from the catalog-host URL into the user's
// Maps dir, emitting progress events to the renderer for the calling
// map id. Validates the URL belongs to our maps-library release host.
ipcMain.handle('download-catalog-map', async (event, payload) => {
    const id = normalizeOptionalString(payload?.id, 64);
    const file = normalizeOptionalString(payload?.file, 260);
    const url = normalizeOptionalString(payload?.url, 2048);
    const expectedSize = Number(payload?.sizeBytes) || 0;

    if (!id || !file || !url) throw new Error('id, file and url required.');

    // URL allow-list: only download from our maps-library asset host on github.com.
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('Invalid URL.'); }
    const repositoryPath = getGitHubRepositoryPath();
    const allowedPrefix = `/${repositoryPath}/releases/download/maps-library-`;
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com' || !parsed.pathname.startsWith(allowedPrefix)) {
        throw new Error('Blocked: catalog download URL must point to the maps-library release on this repo.');
    }

    await ensureUserMapsDir();
    // A plain file name only: the value comes from the renderer.
    if (path.basename(file) !== file || /[<>:"|?*\x00-\x1f]/.test(file) || !MAP_ASSET_EXTENSIONS.has(path.extname(file).toLowerCase())) {
        throw new Error('Invalid map file name.');
    }
    const destPath = path.join(getUserMapsDir(), file);
    const tmpPath = `${destPath}.part`;

    const sender = event.sender;
    const sendProgress = (data) => sender.send('catalog-download-progress', { id, ...data });

    const request = net.request({ url, redirect: 'follow' });
    return new Promise((resolve, reject) => {
        request.on('response', async (response) => {
            if (response.statusCode !== 200) {
                reject(new Error(`Download failed: HTTP ${response.statusCode}`));
                return;
            }
            const total = Number(response.headers['content-length']) || expectedSize || 0;
            let received = 0;
            try {
                const fileHandle = await fs.open(tmpPath, 'w');
                response.on('data', (chunk) => {
                    received += chunk.length;
                    fileHandle.write(chunk).catch(() => {});
                    if (total > 0) {
                        sendProgress({ percent: Math.round((received / total) * 100), received, total });
                    } else {
                        sendProgress({ percent: 0, received, total: 0 });
                    }
                });
                response.on('end', async () => {
                    try {
                        await fileHandle.close();
                        await fs.rename(tmpPath, destPath);
                        sendProgress({ percent: 100, received, total: total || received, done: true });
                        resolve({ id, file, sizeBytes: received });
                    } catch (err) {
                        reject(err);
                    }
                });
                response.on('error', async (err) => {
                    await fileHandle.close().catch(() => {});
                    await fs.unlink(tmpPath).catch(() => {});
                    reject(err);
                });
            } catch (err) {
                reject(err);
            }
        });
        request.on('error', (err) => reject(err));
        request.end();
    });
});

// Legacy handler signature (kept for safety)
ipcMain.handle('open-user-maps-folder', async () => {
    const dir = await ensureUserMapsDir();
    await shell.openPath(dir);
    return dir;
});

// IPC Handler for importing a map asset (from extractor / file picker).
// Writes into the user-data Maps directory so it survives app updates
// and doesn't require write access to Program Files.
ipcMain.handle('import-map-asset', async (event, sourcePath, preferredName) => {
    try {
        const mapsDir = await ensureUserMapsDir();
        let targetFile = sourcePath;
        
        // Smart parse: If the UI passed a directory (e.g. Map_2 folder), automatically locate the image inside
        if (!path.extname(sourcePath)) {
            const stat = await fs.stat(sourcePath);
            if (stat.isDirectory()) {
                const files = await fs.readdir(sourcePath);
                const img = files.find(f => f.match(/\.(png|jpe?g|tif|dds|webp)$/i));
                if (!img) throw new Error("No map texture found inside the extracted directory.");
                targetFile = path.join(sourcePath, img);
            }
        }

        const sourceExtension = path.extname(targetFile).toLowerCase();
        const requestedName = preferredName
            ? `${preferredName.replace(/\.[^.]+$/, '')}${sourceExtension}`
            : path.basename(targetFile);
        const fileName = sanitizeMapAssetFileName(requestedName, sourceExtension || '.png');
        const { candidateName, candidatePath } = await getAvailableMapAssetPath(mapsDir, fileName);

        // Copy the physical file. The map list (renderer-side) is now
        // built by scanning the user-data Maps directory at runtime —
        // no maps.js manifest to update.
        await fs.copyFile(targetFile, candidatePath);

        // Generate a friendly name (e.g. "my_map_tile.png" -> "My Map Tile")
        let friendlyName = mapAssetFriendlyName(candidateName);
        if (preferredName && preferredName.trim()) {
            friendlyName = preferredName.trim().replace(/\s+/g, ' ');
        }

        return { success: true, friendlyName, fileName: candidateName };
    } catch (err) {
        console.error('Import Error:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('save-map-asset-data-url', async (event, payload) => {
    try {
        const mapsDir = await ensureUserMapsDir();
        const { buffer, fallbackExtension } = parseImageDataUrl(payload?.dataUrl);
        const fileName = sanitizeMapAssetFileName(payload?.preferredName, fallbackExtension);
        const { candidateName, candidatePath } = await getAvailableMapAssetPath(mapsDir, fileName);

        await fs.writeFile(candidatePath, buffer);

        return {
            success: true,
            friendlyName: mapAssetFriendlyName(candidateName),
            fileName: candidateName
        };
    } catch (err) {
        console.error('Save Map Asset Error:', err);
        return { success: false, error: err.message };
    }
});

registerDesktopIntegrations({
    app,
    getEditorWindow,
    ipcMain,
    shell,
    net,
    packageMetadata,
    logger,
    getGitHubRepositoryPath,
    isSafeGitHubReleaseUrl
});
