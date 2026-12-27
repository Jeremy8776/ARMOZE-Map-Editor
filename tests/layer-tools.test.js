const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createEditor } = require('./helpers/editor-harness');

const TOOL_FILES = [
    'js/zones/marker-symbols.js', 'js/zones/zone-label-utils.js', 'js/tools/zone-label-hit-tester.js',
    'js/tools/zone-snap-preview-builder.js', 'js/tools/overlay-transform-controller.js',
    'js/tools/selection-gestures.js', 'js/tools/select-tool.js', 'js/ui/layer-group-ui.js'
];
const plain = value => JSON.parse(JSON.stringify(value));

async function editorWithTool() {
    const editor = createEditor();
    const { app, context } = editor;
    context.document.removeEventListener = () => {};
    TOOL_FILES.forEach(file => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file }));
    Object.assign(app.core, {
        container: { style: {} }, snapEnabled: false, snapToGrid: point => point,
        ctx: { save() {}, restore() {}, measureText: () => ({ width: 1 }) }
    });
    await editor.openMap('a.png', 1000, 1000);
    const tool = new context.SelectTool(app.core, app.zoneManager, app.imageOverlayManager, app.layerOrderService);
    tool.onDragComplete = () => app.commitEdit();
    const rect = (name, x, y, width = 10, height = 10, extra = {}) =>
        app.zoneManager.createZone('rectangle', { name, showLabel: false, x, y, width, height, ...extra });
    const drag = (from, to, keys = {}) => {
        const point = ([x, y]) => ({ x, y });
        tool.onDown(point(from), keys);
        if (to) tool.onMove(point(to), keys);
        tool.onUp(point(to || from), keys);
    };
    const names = () => plain(app.zoneManager.getSelectedZones().map(zone => zone.name));
    const at = name => { const { x, y } = app.zoneManager.getZones().find(zone => zone.name === name); return [x, y]; };
    const steps = () => app.historyManager.getHistoryIndex();
    return { ...editor, tool, rect, drag, names, at, steps };
}

test('shift-click and the selection box select several zones', async () => {
    const { app, rect, drag, names } = await editorWithTool();
    rect('A', 0, 0); rect('B', 100, 0); rect('C', 300, 0);
    app.zoneManager.selectZone(null);
    drag([5, 5]);
    drag([105, 5], null, { shiftKey: true });
    assert.deepEqual(names(), ['A', 'B']);
    drag([5, 5], null, { shiftKey: true });
    assert.deepEqual(names(), ['B']);

    drag([-20, -20], [200, 50]);
    assert.deepEqual(names(), ['A', 'B']);
    drag([280, -20], [400, 50], { shiftKey: true });
    assert.deepEqual(names(), ['A', 'B', 'C']);
    drag([50, 50], [305, 5]);
    assert.deepEqual(names(), [], 'a zone partly in the box is not selected');
});

test('dragging one selected zone moves all of them as one undo step, except locked ones', async () => {
    const { app, rect, drag, at, steps } = await editorWithTool();
    const ids = [rect('A', 0, 0), rect('B', 100, 0), rect('L', 200, 0, 10, 10, { locked: true })].map(zone => zone.id);
    app.zoneManager.selectZones(ids);
    const before = steps();
    drag([5, 5], [25, 35]);
    assert.deepEqual([at('A'), at('B'), at('L')], [[20, 30], [120, 30], [200, 0]]);
    assert.equal(steps(), before + 1);
    app.historyManager.undo();
    assert.deepEqual([at('A'), at('B')], [[0, 0], [100, 0]]);
});

test('a click on one of several selected zones picks only that one', async () => {
    const { app, rect, drag, names } = await editorWithTool();
    app.zoneManager.selectZones([rect('A', 0, 0).id, rect('B', 100, 0).id]);
    drag([5, 5]);
    assert.deepEqual(names(), ['A']);
});

test('points are added by dragging a side and removed with alt-click', async () => {
    const { app, tool, drag, steps } = await editorWithTool();
    const square = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y }));
    app.zoneManager.createZone('polygon', { name: 'P', showLabel: false, points: square });
    const points = () => plain(app.zoneManager.getSelectedZone().points.map(({ x, y }) => [x, y]));

    const start = steps();
    drag([50, 0]);
    assert.equal(points().length, 4, 'a click on a side changes nothing');
    assert.equal(steps(), start);
    drag([50, 0], [50, -40]);
    assert.deepEqual(points(), [[0, 0], [50, -40], [100, 0], [100, 100], [0, 100]]);
    drag([0, 50], [-30, 50]);
    assert.deepEqual(points().at(-1), [-30, 50], 'the closing side works too');
    assert.equal(steps(), start + 2);

    drag([50, -40], null, { altKey: true });
    drag([-30, 50], null, { altKey: true });
    drag([0, 0], null, { altKey: true });
    assert.equal(points().length, 3);
    drag([100, 0], null, { altKey: true });
    assert.equal(points().length, 3, 'a polygon keeps three points');
    assert.deepEqual(plain(tool.gestures.menuAt({ x: 100, y: 0 }).items), []);
});

test('a style change reaches the whole selection, but only the fields that changed', async () => {
    const { app, rect } = await editorWithTool();
    const a = rect('A', 0, 0, 10, 10, { color: '#111111', borderWidth: 8 });
    const b = rect('B', 50, 0, 10, 10, { color: '#222222' });
    app.zoneManager.selectZones([a.id, b.id]);
    // The inspector writes its whole form, including defaults B never had.
    const form = { name: 'B', labelText: 'B', color: '#222222', profileId: 'safe', borderWidth: 3, style: 'solid', fillOpacity: 0.4, opacity: 0.4 };
    app.zoneManager.updateSelection({ ...form, fillOpacity: 0.9, opacity: 0.9 });
    const first = app.zoneManager.getZone(a.id);
    assert.deepEqual([first.name, first.color, first.borderWidth, first.fillOpacity, first.opacity], ['A', '#111111', 8, 0.9, 0.9]);

    app.zoneManager.updateSelection({ ...form, profileId: 'opfor', color: '#ff0000' });
    const second = app.zoneManager.getZone(a.id);
    assert.deepEqual([second.name, second.color, second.borderWidth], ['A', '#ff0000', 3], 'a profile sets the whole look');
});

test('align uses the selection, or a locked zone when there is one', async () => {
    const { app, rect, at, steps } = await editorWithTool();
    const a = rect('A', 0, 0, 10, 10);
    const b = rect('B', 50, 40, 20, 20);
    app.zoneManager.selectZones([a.id, b.id]);
    app.layerActions.align('right');
    assert.deepEqual([at('A'), at('B')], [[60, 0], [50, 40]]);
    const before = steps();
    app.layerActions.align('right');
    assert.equal(steps(), before, 'nothing to move is not an undo step');

    app.zoneManager.updateZone(a.id, { locked: true });
    app.layerActions.align('top');
    assert.deepEqual([at('A'), at('B')], [[60, 0], [50, 0]]);
});

test('distribute makes equal gaps between zones of different sizes', async () => {
    const { app, rect, at } = await editorWithTool();
    app.zoneManager.selectZones([rect('A', 0, 0, 10), rect('C', 100, 0, 20), rect('B', 12, 0, 30)].map(zone => zone.id));
    app.layerActions.distribute('x');
    assert.deepEqual([at('A'), at('B'), at('C')], [[0, 0], [40, 0], [100, 0]]);
});

test('a locked zone cannot be moved, changed, clicked or deleted, but can be unlocked', async () => {
    const { app, rect, drag, names, toasts, zoneNames } = await editorWithTool();
    const zone = rect('A', 0, 0);
    app.layerActions.toggleLockSelected();
    assert.equal(app.zoneManager.updateZone(zone.id, { color: '#000000' }), null);
    app.layerActions.deleteSelected();
    assert.deepEqual(zoneNames(), ['A']);
    assert.match(toasts.join(), /locked zone was not deleted/);
    app.zoneManager.selectZone(null);
    drag([5, 5]);
    assert.deepEqual(names(), []);
    assert.ok(app.zoneManager.updateZone(zone.id, { visible: false }));
    app.zoneManager.selectZone(zone.id);
    app.layerActions.toggleLockSelected();
    app.layerActions.deleteSelected();
    assert.deepEqual(zoneNames(), []);
});

test('groups stay together in the layer order and can be renamed and removed', async () => {
    const { app, context, rect } = await editorWithTool();
    const [a, , c] = ['A', 'B', 'C', 'D'].map((name, index) => rect(name, index * 20, 0));
    app.zoneManager.selectZones([a.id, c.id]);
    app.layerActions.groupSelected();
    const list = () => context.LayerGroupUI.rows(app.layerOrderService.getLayers())
        .map(row => (row.group ? `[${row.group}]` : row.layer.item.name)).join(' ');
    assert.equal(list(), 'D [Group 1] C A B');
    app.layerActions.renameGroup('Group 1', ' North ');
    assert.equal(list(), 'D [North] C A B');

    app.layerActions.drop({ kind: 'zone', id: app.zoneManager.getZones()[3].id }, 2);
    assert.equal(list(), '[North] C A D B', 'a layer dropped on a member joins');
    app.zoneManager.selectZone(null);
    app.layerActions.drop({ kind: 'zone', id: c.id }, 3);
    assert.equal(list(), '[North] A D B C', 'a layer dropped outside leaves');
    app.layerActions.drop({ group: 'North' }, 3);
    assert.equal(list(), 'B C [North] A D');
    app.layerActions.ungroup('North');
    assert.equal(list(), 'B C A D');
});

test('a dragged group is placed beside another group, not inside it', async () => {
    const { app, rect } = await editorWithTool();
    const zones = ['A', 'B', 'C', 'D', 'E'].map((name, index) => rect(name, index * 20, 0));
    app.layerActions.setGroup(app.layerActions.zoneLayers([zones[0].id, zones[1].id]), 'One');
    app.layerActions.setGroup(app.layerActions.zoneLayers([zones[2].id, zones[3].id, zones[4].id]), 'Two');
    app.layerActions.drop({ group: 'One' }, 1);
    assert.equal(app.layerOrderService.getLayers().map(({ item }) => item.name).join(''), 'BAEDC');
});

test('copies start unlocked and outside groups, and several are pasted together', async () => {
    const { app, rect, names } = await editorWithTool();
    app.zoneManager.selectZones([rect('A', 0, 0).id, rect('B', 20, 0).id]);
    app.layerActions.groupSelected();
    app.layerActions.toggleLockSelected();
    app.layerActions.copy(app.zoneManager.selectedZoneIds);
    app.layerActions.paste();
    assert.deepEqual(names(), ['A (Pasted)', 'B (Pasted)']);
    assert.ok(app.zoneManager.getSelectedZones().every(zone => !zone.locked && !zone.group));
});

test('locks and groups are saved with zones and images, and bad values are dropped', () => {
    const { context } = createEditor();
    const zone = { shape: 'marker', cx: 1, cy: 1, locked: true, group: ' North ' };
    assert.deepEqual(plain(context.ProjectSanitizer.zones([zone, { ...zone, locked: 'yes', group: 7 }])
        .map(({ locked, group }) => [locked, group])), [[true, 'North'], [null, null]]);

    const manager = new context.ImageOverlayManager(() => {});
    manager.setOverlays(context.ProjectSanitizer.overlays([{ name: 'Logo', x: 1, width: 5, height: 5, locked: true, group: 'North' }]));
    const [overlay] = manager.getOverlays();
    assert.equal(manager.updateOverlay(overlay.id, { x: 50 }), null);
    manager.deleteOverlay(overlay.id);
    assert.deepEqual(plain(manager.serializeOverlays().map(({ x, locked, group }) => [x, locked, group])), [[1, true, 'North']]);
});

test('Shift on the corner of a selected image still resizes it freely', async () => {
    const { app, drag } = await editorWithTool();
    app.imageOverlayManager.setOverlays([{ id: 'img', name: 'Logo', sourceType: 'image', src: 'data:image/png;base64,AAAA', x: 100, y: 100, width: 100, height: 100, visible: true, opacity: 1, rotation: 0 }]);
    app.imageOverlayManager.selectOverlay('img');
    drag([200, 200], [300, 220], { shiftKey: true });
    const { width, height } = app.imageOverlayManager.getSelectedOverlay();
    assert.deepEqual([Math.round(width), Math.round(height)], [200, 120]);
});

test('a colour written in capitals is not a change', async () => {
    const { app, rect } = await editorWithTool();
    const a = rect('A', 0, 0, 10, 10, { color: '#111111' });
    const b = rect('B', 50, 0, 10, 10, { color: '#AABBCC' });
    app.zoneManager.selectZones([a.id, b.id]);
    app.zoneManager.updateSelection({ color: '#aabbcc', borderWidth: 9 });
    assert.deepEqual([app.zoneManager.getZone(a.id).color, app.zoneManager.getZone(a.id).borderWidth], ['#111111', 9]);
});

test('a copy of a locked, grouped image starts unlocked and outside the group', async () => {
    const { app } = await editorWithTool();
    const images = app.imageOverlayManager;
    images.overlays.push(images.normalizeOverlay({ id: 'logo', name: 'Logo', width: 50, height: 50, locked: true, group: 'HQ' }));
    images.selectOverlay('logo');
    app.duplicateSelectedOverlay();
    const [original, copy] = images.overlays;
    assert.deepEqual([original.locked, original.group], [true, 'HQ']);
    assert.ok(!copy.locked && !copy.group);
});

test('a toolbar button can be hidden', () => {
    const css = fs.readFileSync(path.join(__dirname, '../css/layout.css'), 'utf8');
    assert.match(css, /\.tool-btn\[hidden\]\s*\{\s*display: none;/);
});
