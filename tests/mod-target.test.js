const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = (request, ...rest) => (request === 'electron' ? { BrowserWindow: class {} } : originalLoad(request, ...rest));
const { MOD_FILES, assertAddonDirectory, isUntouchedExport, registerModTargetIpc, sendScripts, stampScript } = require('../mod-target');
Module._load = originalLoad;
const { parseSteamLibraries, readCompileResult } = require('../workbench-check');

const SCRIPTS = { game: 'class Game {}\n', workbench: 'class Plugin {}\n' };
const windowsOnly = { skip: process.platform !== 'win32' && 'addon folders are Windows paths' };

function tempAddon(t, files = { 'addon.gproj': 'GameProject {}' }) {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'armoze-mod-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [name, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        fs.writeFileSync(path.join(dir, name), text);
    }
    return dir;
}
const read = (dir, key) => fs.readFileSync(path.join(dir, MOD_FILES[key]), 'utf8');

test('only a source addon folder is accepted', windowsOnly, async (t) => {
    const dir = tempAddon(t);
    assert.equal((await assertAddonDirectory(dir)).gproj, path.join(dir, 'addon.gproj'));
    await assert.rejects(assertAddonDirectory(tempAddon(t, {})), /not an addon folder/);
    await assert.rejects(assertAddonDirectory(tempAddon(t, { 'a.gproj': '', 'data.pak': '' })), /packed/);
    await assert.rejects(assertAddonDirectory(path.join(dir, 'missing')));
    await assert.rejects(assertAddonDirectory('\\\\server\\share'));
    await assert.rejects(assertAddonDirectory(undefined));
});

test('scripts go into the two script folders and can be sent again', windowsOnly, async (t) => {
    const dir = tempAddon(t);
    assert.equal((await sendScripts(dir, SCRIPTS)).sent, true);
    assert.ok(read(dir, 'game').endsWith(SCRIPTS.game));
    assert.ok(read(dir, 'workbench').endsWith(SCRIPTS.workbench));
    assert.equal((await sendScripts(dir, { ...SCRIPTS, game: 'class New {}\n' })).sent, true);
    assert.match(read(dir, 'game'), /class New/);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'Scripts', 'Game')), ['SCR_ZoneManagerComponent.c']);
});

test('a foreign or edited file is kept until that exact content is approved', windowsOnly, async (t) => {
    const dir = tempAddon(t, { 'addon.gproj': '', [MOD_FILES.game]: 'class Mine {}' });
    const first = await sendScripts(dir, SCRIPTS);
    assert.equal(first.sent, false);
    assert.deepEqual(first.conflicts.map(c => [c.file, c.edited]), [[MOD_FILES.game, false]]);
    assert.equal(read(dir, 'game'), 'class Mine {}');
    assert.equal(fs.existsSync(path.join(dir, MOD_FILES.workbench)), false, 'nothing is written while a question is open');

    const approved = { [MOD_FILES.game]: first.conflicts[0].checksum };
    fs.writeFileSync(path.join(dir, MOD_FILES.game), 'class MineChanged {}');
    assert.equal((await sendScripts(dir, SCRIPTS, approved)).sent, false, 'the approval was for other content');
    fs.writeFileSync(path.join(dir, MOD_FILES.game), 'class Mine {}');
    assert.equal((await sendScripts(dir, SCRIPTS, approved)).sent, true);

    fs.appendFileSync(path.join(dir, MOD_FILES.workbench), '// my tweak\n');
    const edited = await sendScripts(dir, SCRIPTS);
    assert.deepEqual(edited.conflicts.map(c => [c.file, c.edited]), [[MOD_FILES.workbench, true]]);
});

test('changed line endings are not an edit, a missing stamp is', () => {
    const text = stampScript('a\r\nb\n');
    assert.equal(isUntouchedExport(text), true);
    assert.equal(isUntouchedExport(text.replace(/\n/g, '\r\n')), true);
    assert.equal(isUntouchedExport(`${text} `), false);
    assert.equal(isUntouchedExport('// ARMOZE Zone Definitions'), false);
});

test('a linked script folder cannot lead the export out of the addon', windowsOnly, async (t) => {
    const dir = tempAddon(t);
    const outside = tempAddon(t, {});
    fs.mkdirSync(path.join(dir, 'Scripts'));
    fs.symlinkSync(outside, path.join(dir, 'Scripts', 'Game'), 'junction');
    await assert.rejects(sendScripts(dir, SCRIPTS), /outside the addon/);
    assert.deepEqual(fs.readdirSync(outside), []);
});

test('the renderer can neither name the folder nor send without one', windowsOnly, async (t) => {
    const userData = tempAddon(t, {});
    const dir = tempAddon(t);
    const handlers = {};
    let picked = null;
    registerModTargetIpc({
        app: { getPath: () => userData },
        ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
        dialog: { showOpenDialog: async () => ({ canceled: !picked, filePaths: picked ? [picked] : [] }) },
        logger: { info() {}, warn() {} },
        checkAddon: async addon => ({ status: 'pass', errors: [], dir: addon.dir })
    });
    const refused = await handlers['mod-target-send'](null, { dir, addonDir: dir, scripts: SCRIPTS });
    assert.deepEqual([refused.ok, refused.error], [false, 'Choose your mod folder first.']);

    picked = userData;
    assert.match((await handlers['mod-target-choose']()).error, /not an addon folder/);
    picked = dir;
    assert.equal((await handlers['mod-target-choose']()).dir, dir);
    picked = null;
    assert.equal((await handlers['mod-target-choose']()).dir, dir, 'cancelling keeps the folder');
    assert.equal(await handlers['mod-target-get'](), dir);
    assert.equal((await handlers['mod-target-send'](null, { scripts: SCRIPTS })).sent, true);
    assert.equal((await handlers['mod-target-check']()).dir, dir);
    fs.rmSync(path.join(dir, 'addon.gproj'));
    assert.equal((await handlers['mod-target-send'](null, { scripts: SCRIPTS })).ok, false, 'checked again on every use');
});

const LOADED = ['WorkbenchGame', 'Game'].map(name => `20:48:06.545    SCRIPT       : Module: ${name}; loaded 171x files;`).join('\n');
const OWN = ['Scripts\\Game\\SCR_ZoneManagerComponent.c', 'Scripts\\Game\\Other.c'];

test('a compile check passes only when both modules loaded', () => {
    assert.equal(readCompileResult(LOADED, OWN).status, 'pass');
    assert.equal(readCompileResult('', OWN).status, 'unknown');
    assert.equal(readCompileResult(LOADED.split('\n')[1], OWN).status, 'unknown');
});

test('a compile check names errors in the addon and only counts the knock-on ones', () => {
    const log = `${LOADED.split('\n')[1]}
20:47:22.481    SCRIPT    (E): @"Scripts/Game/SCR_ZoneManagerComponent.c,198": Undefined function 'NoSuchFn'
20:47:22.481    SCRIPT    (E): @"Scripts/Game/SCR_ZoneManagerComponent.c,198": Undefined function 'NoSuchFn'
20:47:22.511    SCRIPT    (E): @"Scripts/Game/UI/SCR_Vanilla.c,489": Error in parameters
20:47:22.879    SCRIPT    (E): Can't compile "Game" script module!`;
    const result = readCompileResult(log, OWN);
    assert.equal(result.status, 'fail');
    assert.deepEqual(result.errors, ["Scripts/Game/SCR_ZoneManagerComponent.c, line 198: Undefined function 'NoSuchFn'"]);
    assert.equal(result.otherErrors, 2);
    assert.equal(readCompileResult(`${LOADED}\nSCRIPT (E): Can't compile "WorkbenchGame" script module!`, OWN).status, 'fail');
});

test('Steam library folders are read from its settings file', () => {
    assert.deepEqual(parseSteamLibraries('"0" { "path"  "C:\\\\Steam" }\n"1" { "path" "D:\\\\Games\\\\Steam" }'), ['C:\\Steam', 'D:\\Games\\Steam']);
});

function createUI(responses, answers) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js/ui/mod-export-ui.js'), 'utf8');
    const context = { window: {}, ExportHandler: { readSettings: () => ({}) } };
    const ModExportUI = vm.runInNewContext(`${source};ModExportUI`, context);
    const seen = { sent: [], alerts: [], asked: [] };
    const app = {
        exportDialogUI: { applyCoordinateInputs: () => true, confirmCoordinates: async () => true },
        exportHandler: { isEmpty: () => false, buildModScripts: () => SCRIPTS },
        notificationService: {
            showAlert: async (message, options) => { seen.alerts.push([options.title, message]); },
            showConfirm: async (message) => { seen.asked.push(message); return answers.shift(); },
            showToast() {}
        }
    };
    const ui = new ModExportUI(app, {
        sendToMod: async (payload) => { seen.sent.push(JSON.parse(JSON.stringify(payload.approved))); return responses.shift(); },
        checkMod: async () => ({ ok: true, status: 'fail', errors: ['x.c, line 1: bad'] })
    });
    Object.assign(ui, { dir: 'C:\\mod', sendButton: {}, compile: { checked: true } });
    return { ui, seen };
}
const conflict = { ok: true, sent: false, conflicts: [{ file: 'a.c', checksum: 'abc', edited: true }] };

test('sending asks before replacing and stops on no', async () => {
    const { ui, seen } = createUI([conflict], [false]);
    await ui.send();
    assert.match(seen.asked[0], /a\.c was changed after ARMOZE wrote it/);
    assert.deepEqual(seen.sent, [{}]);
    assert.deepEqual(seen.alerts, []);
    assert.equal(ui.busy, false);
});

test('sending passes on the approved content and reports the compile result', async () => {
    const { ui, seen } = createUI([conflict, { ok: true, sent: true, files: ['a.c'] }], [true]);
    await ui.send();
    assert.deepEqual(seen.sent, [{}, { 'a.c': 'abc' }]);
    assert.equal(seen.alerts[0][0], 'Compile Check Failed');
    assert.match(seen.alerts[0][1], /x\.c, line 1: bad/);
});
