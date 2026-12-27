/**
 * Editor and documentation windows.
 *
 * Invariants:
 * - The preload bridge exists only in the editor window, and that window only
 *   ever shows index.html. Navigation elsewhere is blocked, so remote content
 *   can never reach the bridge.
 * - The docs open in their own window. Showing them must not unload the
 *   editor, because open tabs live only in the renderer's memory.
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { BrowserWindow } = require('electron');

const APP_DIR = __dirname;
let editorWindow = null;
let docsWindow = null;

function getEditorWindow() {
    return editorWindow && !editorWindow.isDestroyed() ? editorWindow : null;
}

function createEditorWindow() {
    const mainWindow = new BrowserWindow({
        width: 1366,
        height: 900,
        minWidth: 1024,
        minHeight: 768,
        icon: path.join(APP_DIR, 'logo-icon.png'),
        autoHideMenuBar: true,
        backgroundColor: '#080a0d',
        title: 'ARMOZE',
        frame: false,
        webPreferences: {
            preload: path.join(APP_DIR, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });
    editorWindow = mainWindow;

    mainWindow.on('maximize', () => mainWindow.webContents.send('window-state', 'maximized'));
    mainWindow.on('unmaximize', () => mainWindow.webContents.send('window-state', 'restored'));
    mainWindow.once('ready-to-show', () => mainWindow.maximize());
    mainWindow.on('closed', () => {
        editorWindow = null;
        if (docsWindow && !docsWindow.isDestroyed()) docsWindow.close();
    });

    mainWindow.loadFile(path.join(APP_DIR, 'index.html'));
    return mainWindow;
}

function openDocsWindow() {
    if (docsWindow && !docsWindow.isDestroyed()) {
        if (docsWindow.isMinimized()) docsWindow.restore();
        docsWindow.focus();
        return;
    }

    docsWindow = new BrowserWindow({
        width: 1120,
        height: 860,
        icon: path.join(APP_DIR, 'logo-icon.png'),
        autoHideMenuBar: true,
        backgroundColor: '#080a0d',
        title: 'ARMOZE Documentation',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    docsWindow.on('closed', () => { docsWindow = null; });
    docsWindow.loadFile(path.join(APP_DIR, 'docs.html'));
}

/** Same page, ignoring the hash and query, so reloads and anchors still work. */
function isSamePage(targetUrl, currentUrl) {
    const strip = (url) => String(url || '').split(/[?#]/)[0];
    return strip(targetUrl) === strip(currentUrl);
}

function isProjectGitHubUrl(url, repositoryPath) {
    try {
        const parsed = new URL(url);
        const base = `/${repositoryPath}`;
        return parsed.protocol === 'https:' && parsed.hostname === 'github.com' &&
            (parsed.pathname === base || parsed.pathname.startsWith(`${base}/`));
    } catch {
        return false;
    }
}

/** Block navigation away from the app's own pages and any popup window. */
function hardenWebContents({ app, shell, getGitHubRepositoryPath }) {
    const ownPages = ['index.html', 'docs.html'].map(file => pathToFileURL(path.join(APP_DIR, file)).toString());

    app.on('web-contents-created', (event, contents) => {
        contents.on('will-navigate', (navigation, url) => {
            const current = contents.getURL();
            if (!isSamePage(url, current) || !ownPages.some(page => isSamePage(url, page))) {
                navigation.preventDefault();
            }
        });
        contents.setWindowOpenHandler(({ url }) => {
            if (isProjectGitHubUrl(url, getGitHubRepositoryPath())) shell.openExternal(url);
            return { action: 'deny' };
        });
    });
}

function registerWindowIpc({ ipcMain }) {
    // Resolve the window from the sender. The focused window can be the docs
    // window, or nothing at all.
    const senderWindow = (event) => BrowserWindow.fromWebContents(event.sender);

    ipcMain.handle('window-minimize', (event) => { senderWindow(event)?.minimize(); });
    ipcMain.handle('window-maximize', (event) => {
        const win = senderWindow(event);
        if (win?.isMaximized()) win.unmaximize(); else win?.maximize();
    });
    ipcMain.handle('window-close', (event) => { senderWindow(event)?.close(); });
    ipcMain.handle('window-is-maximized', (event) => senderWindow(event)?.isMaximized() ?? false);
    ipcMain.handle('open-documentation', () => { openDocsWindow(); });
}

module.exports = {
    createEditorWindow,
    getEditorWindow,
    hardenWebContents,
    isProjectGitHubUrl,
    isSamePage,
    registerWindowIpc
};
