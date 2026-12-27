/** Exported images: annotation size, output size, and the calibration check. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
function load(files, globals = {}) {
    const context = { console, ...globals };
    context.window = context;
    vm.createContext(context);
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
    return context;
}

const Options = load(['js/services/export-image-options.js']).ExportImageOptions;

/** Records the style in force at each stroke. */
function recorder() {
    const strokes = [];
    const ctx = {
        dash: [], setLineDash(dash) { this.dash = Array.from(dash); },
        stroke() { strokes.push({ width: this.lineWidth, dash: this.dash, cap: this.lineCap }); },
        fill() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, rect() {}
    };
    return { ctx, strokes };
}
const Painter = load(['js/zones/zone-geometry.js', 'js/zones/zone-shape-painter.js'], { Utils: { hexToRgba: color => color } }).ZoneShapePainter;

test('borders and labels grow with the map so they stay readable', () => {
    const map = { mapWidth: 6000, mapHeight: 3000, zoom: 0.25 };
    assert.equal(Options.annotationScale('readable', map), 5);
    assert.equal(Options.annotationScale('view', map), 4);
    assert.equal(Options.annotationScale('pixels', map), 1);
    assert.equal(Options.annotationScale('readable', { mapWidth: 600, mapHeight: 600, zoom: 1 }), 1);
});

test('the export and the editor draw the same border at the same scale', () => {
    const zone = { shape: 'rectangle', color: '#fff', borderWidth: 4, style: 'dashed', x: 0, y: 0, width: 9, height: 9 };
    const { ctx, strokes } = recorder();
    Painter.draw(ctx, zone, { unit: 1 / 0.25 });
    Painter.draw(ctx, zone, { unit: Options.annotationScale('view', { mapWidth: 1, mapHeight: 1, zoom: 0.25 }) });
    assert.deepEqual(strokes[0], strokes[1]);
    assert.deepEqual(strokes[0].dash, [80, 48]);
});

test('a line uses its own border width', () => {
    const { ctx, strokes } = recorder();
    Painter.draw(ctx, { shape: 'line', color: '#fff', borderWidth: 10, x1: 0, y1: 0, x2: 5, y2: 5 }, { unit: 2 });
    assert.equal(strokes[0].width, 24);
});

test('an image keeps the map size unless power of two is chosen', () => {
    assert.deepEqual({ ...Options.outputSize(4000, 3000, false) }, { width: 4000, height: 3000 });
    assert.deepEqual({ ...Options.outputSize(4000, 3000, true) }, { width: 4096, height: 4096 });
    assert.deepEqual({ ...Options.outputSize(4096, 4096, true) }, { width: 4096, height: 4096 });
    assert.equal(Options.defaultPowerOf2('image'), true);
    assert.equal(Options.defaultPowerOf2('image_with_map'), false);
    assert.match(Options.describeSize(4000, 3000, true), /4096 × 4096.*4000 × 3000.*stretched/);
    assert.doesNotMatch(Options.describeSize(6016, 6016, true), /stretched/);
});

function createDialog({ calibrated = false, mapImage = {}, answer = false, format = 'enfusion' } = {}) {
    const context = load(['js/services/coordinate-system-service.js', 'js/ui/export-dialog-ui.js'], {
        ExportImageOptions: Options,
        ExportHandler: { usesWorldCoordinates: name => !name.startsWith('image'), readSettings: () => ({}) }
    });
    const log = { asked: [], alerts: [], exported: [], saved: [] };
    const tab = { calibrated };
    const input = value => ({ value });
    const app = {
        core: { mapImage, mapWidth: 100, mapHeight: 100 },
        elements: {
            mapScale: input('1'), originX: input('0'), originZ: input('0'), exportUncalibrated: {},
            exportModal: { classList: { add() {}, remove() {} }, querySelector: () => ({ value: format }) }
        },
        tabManager: { getActiveTab: () => tab, markActiveTabDirty() { tab.dirty = true; } },
        calibrationService: { saveCalibration: settings => log.saved.push({ ...settings }) },
        exportHandler: { isEmpty: () => false, export: name => log.exported.push(name) },
        notificationService: {
            showConfirm: async message => { log.asked.push(message); return answer; },
            showAlert: async message => { log.alerts.push(message); }
        },
        refreshCoordinateUI() {}
    };
    app.coordinateSystem = new context.CoordinateSystemService(app.core);
    return { dialog: new context.ExportDialogUI(app), app, tab, log };
}

test('world coordinates from an uncalibrated map need a yes', async () => {
    const no = createDialog();
    await no.dialog.export();
    assert.match(no.log.asked[0], /not calibrated/);
    assert.deepEqual(no.log.exported, []);

    const yes = createDialog({ answer: true });
    await yes.dialog.export();
    assert.deepEqual(yes.log.exported, ['enfusion']);
});

test('calibrated maps and plain images are exported without a question', async () => {
    for (const options of [{ calibrated: true }, { format: 'image_with_map' }]) {
        const { dialog, log } = createDialog(options);
        await dialog.export();
        assert.equal(log.asked.length, 0);
        assert.equal(log.exported.length, 1);
    }
});

test('no world coordinates leave the editor without a map', async () => {
    const { dialog, log } = createDialog({ mapImage: null, calibrated: true });
    await dialog.export();
    assert.match(log.alerts[0], /Open the map first/);
    assert.deepEqual(log.exported, []);
});

test('a scale typed in the export window is kept for the map', async () => {
    const { dialog, app, tab, log } = createDialog();
    app.elements.mapScale.value = '1.5';
    app.elements.originX.value = '2000';
    await dialog.export();
    assert.deepEqual(log.saved, [{ scale: 1.5, originX: 2000, originZ: 0 }]);
    assert.ok(tab.calibrated && tab.dirty);
    assert.equal(log.asked.length, 0);
});

test('the power of two choice is kept for each format until the app closes', () => {
    const { ExportDialogUI } = load(['js/services/export-image-options.js', 'js/ui/export-dialog-ui.js']);
    const listeners = {};
    const element = (name) => ({ addEventListener: (type, run) => { listeners[name] = run; } });
    const names = ['btnExport', 'btnCloseExport', 'btnCancelExport', 'btnConfirmExport'];
    const elements = Object.fromEntries(names.map(name => [name, element(name)]));
    let format = 'image_with_map';
    Object.assign(elements, {
        resizePow2: { ...element('resizePow2'), checked: false },
        imageExportSettings: {}, imageExportSize: {},
        exportModal: {
            ...element('exportModal'), classList: { add() {}, remove() {} },
            querySelector: () => ({ value: format }), querySelectorAll: () => []
        }
    });
    const dialog = new ExportDialogUI({ elements, core: {}, refreshCoordinateUI() {} });
    dialog.init();
    const open = (name) => { format = name; dialog.show(); return elements.resizePow2.checked; };

    assert.equal(open('image_with_map'), false);
    elements.resizePow2.checked = true;
    listeners.resizePow2();
    assert.equal(open('image'), true, 'the other format keeps its default');
    assert.equal(open('image_with_map'), true);
});
