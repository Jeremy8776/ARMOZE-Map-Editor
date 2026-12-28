/**
 * Makes the pictures in the README with the editor's own drawing code:
 *   npx electron docs/art/pictures.js
 *
 * It opens index.html in a window that never shows. Settings go to a temporary
 * profile, so the installed app is not touched. The terrain is made up: see
 * terrain.js.
 */
const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'armoze-art-'));
const MAP = path.join(profile, 'Example.jpg');
app.setPath('userData', profile);
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const answers = {
    'get-map-catalog': () => ({
        schemaVersion: 2,
        maps: [{
            id: 'example', name: 'Example', file: 'Example.jpg', sizeBytes: 0,
            calibration: {
                status: 'verified', imageWidth: 6016, imageHeight: 6016,
                worldWidth: 12032, worldDepth: 12032, scale: 2, originX: 0, originZ: 0
            }
        }]
    }),
    'list-installed-catalog-maps': () => ['Example.jpg'],
    'list-map-assets': () => [],
    'get-map-asset-url': () => pathToFileURL(MAP).toString(),
    'window-is-maximized': () => true,
    'mod-target-get': () => null
};
for (const [channel, answer] of Object.entries(answers)) ipcMain.handle(channel, answer);

function save(name, image) {
    const picture = typeof image === 'string' ? nativeImage.createFromDataURL(image) : image;
    // Maps are photos to a PNG. JPEG keeps the page light.
    fs.writeFileSync(path.join(__dirname, name), picture.toJPEG(88));
    console.log(name, picture.getSize());
}

async function main() {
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
    await run(fs.readFileSync(path.join(__dirname, 'terrain.js'), 'utf8') + ';0');
    const terrain = await run('ArtTerrain.draw()');
    fs.writeFileSync(MAP, Buffer.from(terrain.split(',')[1], 'base64'));
    await run(`app.fileHandler.loadLocalMapImage('Example.jpg'); 0`);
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
