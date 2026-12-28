/**
 * Makes the pictures in the README with the editor's own drawing code:
 *   npx electron docs/art/pictures.js [path to Belleau.png]
 *
 * It opens index.html in a window that never shows. Settings go to a temporary
 * profile and the map is only read, so the installed app is not touched.
 * Without a path it uses the Belleau Wood map installed from the Map Library.
 */
const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
const MAP = path.resolve(process.argv[2] || path.join(app.getPath('appData'), 'armoze-map-overlay', 'Maps', 'Belleau.png'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'armoze-art-'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const answers = {
    'get-map-catalog': () => JSON.parse(fs.readFileSync(path.join(ROOT, 'Maps', 'catalog.json'), 'utf8')),
    'list-installed-catalog-maps': () => ['Belleau.png'],
    'list-map-assets': () => [],
    'get-map-asset-url': () => pathToFileURL(MAP).toString(),
    'window-is-maximized': () => true,
    'mod-target-get': () => null,
    'get-downloads-path': () => ''
};
for (const [channel, answer] of Object.entries(answers)) ipcMain.handle(channel, answer);

function save(name, image) {
    const picture = typeof image === 'string' ? nativeImage.createFromDataURL(image) : image;
    // Maps are photos to a PNG. JPEG keeps the page light.
    fs.writeFileSync(path.join(__dirname, name), picture.toJPEG(88));
    console.log(name, picture.getSize());
}

async function main() {
    if (!fs.existsSync(MAP)) throw new Error(`Map not found: ${MAP}`);
    const win = new BrowserWindow({
        width: 1600, height: 1000, show: false, frame: false, backgroundColor: '#080a0d',
        webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, offscreen: true, backgroundThrottling: false }
    });
    win.webContents.on('console-message', ({ level, message }) => { if (level === 'error') console.error('page:', message); });
    await win.loadFile(path.join(ROOT, 'index.html'));
    const run = (code) => win.webContents.executeJavaScript(code);
    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    await wait(1000);
    await run(fs.readFileSync(path.join(__dirname, 'scenes.js'), 'utf8') + ';0');
    await run(`app.fileHandler.loadLocalMapImage('Belleau.png'); 0`);
    for (let tries = 0; !await run('!!app.core.mapImage'); tries++) {
        if (tries > 60) throw new Error('The map did not open.');
        await wait(500);
    }
    await run(`document.fonts.load('700 40px Rajdhani').then(() => 0)`);
    if (!await run('app.tabManager.isCalibrated()')) throw new Error('The map is not calibrated.');

    save('banner.jpg', await run('ArtScenes.banner()'));
    for (const type of ['conflict', 'hold', 'shrink']) save(`template-${type}.jpg`, await run(`ArtScenes.clear(); ArtScenes.template('${type}')`));
    await run('ArtScenes.operation()');
    save('briefing.jpg', await run('ArtScenes.slide()'));
    await run(`app.zoneManager.selectZone(ArtScenes.operation()); app.render(); document.getElementById('btnFloatClose').click(); 0`);
    // Messages about the map fade out first.
    await wait(6000);
    save('editor.jpg', await win.webContents.capturePage());
}

app.whenReady().then(main).then(() => 0, error => { console.error(error); return 1; }).then(code => {
    app.once('quit', () => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* still in use: the system clears it */ } });
    app.exit(code);
});
