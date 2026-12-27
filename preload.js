const { contextBridge, ipcRenderer } = require('electron');

// Forward renderer-side failures to the main-process log file so
// crashes are diagnosable without DevTools.
window.addEventListener('error', (event) => {
    ipcRenderer.send('renderer-log', {
        level: 'error',
        message: event.message,
        error: {
            name: event.error?.name,
            message: event.error?.message,
            stack: event.error?.stack,
            filename: event.filename,
            lineno: event.lineno,
            colno: event.colno
        }
    });
});

window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    ipcRenderer.send('renderer-log', {
        level: 'error',
        message: `Unhandled promise rejection: ${reason?.message || reason}`,
        error: reason instanceof Error
            ? { name: reason.name, message: reason.message, stack: reason.stack }
            : String(reason)
    });
});

contextBridge.exposeInMainWorld('electronAPI', {
    executeExtractor: (options) => ipcRenderer.invoke('execute-extractor', options),
    onCommandOutput: (callback) => ipcRenderer.on('command-output', (event, data) => callback(data)),
    selectFolder: () => ipcRenderer.invoke('select-folder'),
    getDownloadsPath: () => ipcRenderer.invoke('get-downloads-path'),
    writeClipboard: (text) => ipcRenderer.invoke('write-clipboard', text),
    openPath: (path) => ipcRenderer.invoke('open-path', path),
    listMapAssets: () => ipcRenderer.invoke('list-map-assets'),
    getMapAssetUrl: (fileName) => ipcRenderer.invoke('get-map-asset-url', fileName),
    getMapCatalog: () => ipcRenderer.invoke('get-map-catalog'),
    listInstalledCatalogMaps: () => ipcRenderer.invoke('list-installed-catalog-maps'),
    downloadCatalogMap: (entry) => ipcRenderer.invoke('download-catalog-map', entry),
    deleteCatalogMap: (fileName) => ipcRenderer.invoke('delete-catalog-map', fileName),
    onCatalogDownloadProgress: (callback) => ipcRenderer.on('catalog-download-progress', (event, data) => callback(data)),
    openUserMapsFolder: () => ipcRenderer.invoke('open-user-maps-folder'),
    onWindowState: (callback) => ipcRenderer.on('window-state', (event, state) => callback(state)),
    onUpdateAvailable: (callback) => ipcRenderer.on('update-available', (event, data) => callback(data)),
    onUpdateProgress: (callback) => ipcRenderer.on('update-progress', (event, data) => callback(data)),
    onUpdateDownloaded: (callback) => ipcRenderer.on('update-downloaded', (event, data) => callback(data)),
    onUpdateError: (callback) => ipcRenderer.on('update-error', (event, data) => callback(data)),
    startUpdateDownload: () => ipcRenderer.invoke('start-update-download'),
    quitAndInstall: () => ipcRenderer.invoke('quit-and-install'),
    openExternal: (url) => ipcRenderer.invoke('open-external', url),
    importMapAsset: (sourcePath, friendlyName) => ipcRenderer.invoke('import-map-asset', sourcePath, friendlyName),
    saveMapAssetDataUrl: (payload) => ipcRenderer.invoke('save-map-asset-data-url', payload),
    openLogsFolder: () => ipcRenderer.invoke('open-logs-folder'),
    submitFeedback: (feedback) => ipcRenderer.invoke('submit-feedback', feedback),
    windowMinimize: () => ipcRenderer.invoke('window-minimize'),
    windowMaximize: () => ipcRenderer.invoke('window-maximize'),
    saveProjectFile: (content) => ipcRenderer.invoke('save-project-file', content),
    openDocumentation: () => ipcRenderer.invoke('open-documentation'),
    getModFolder: () => ipcRenderer.invoke('mod-target-get'),
    chooseModFolder: () => ipcRenderer.invoke('mod-target-choose'),
    sendToMod: (payload) => ipcRenderer.invoke('mod-target-send', payload),
    sendOverlayToMod: (payload) => ipcRenderer.invoke('mod-target-send-overlay', payload),
    readWorldZones: () => ipcRenderer.invoke('mod-target-read-zones'),
    checkMod: () => ipcRenderer.invoke('mod-target-check'),
    windowClose: () => ipcRenderer.invoke('window-close'),
    windowIsMaximized: () => ipcRenderer.invoke('window-is-maximized')
});
