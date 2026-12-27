const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createEditor } = require('./helpers/editor-harness');

const circle = (name, extra = {}) => ({ id: name, name, shape: 'circle', cx: 1, cy: 1, radius: 1, ...extra });

test('clicking the active tab keeps its zones and undo history', async () => {
    const editor = createEditor();
    await editor.openMap('a.png');
    editor.addZone('One');
    editor.app.tabManager.switchToTab(0);
    assert.deepEqual(editor.zoneNames(), ['One']);

    editor.app.showUploadScreen(true);
    editor.app.tabManager.switchToTab(0);
    assert.deepEqual(editor.zoneNames(), ['One']);
    assert.equal(editor.app.elements.uploadPrompt.style.display, 'none');
    assert.equal(editor.app.historyManager.canUndo(), true);
});

test('closing the active tab never writes its zones into another tab', async () => {
    for (const closing of [0, 1, 2]) {
        const editor = createEditor({ answers: [true] });
        for (const name of ['a', 'b', 'c']) {
            await editor.openMap(`${name}.png`);
            editor.addZone(name);
        }
        editor.app.tabManager.switchToTab(closing);
        await editor.app.tabManager.closeTab(closing);
        const tabs = editor.app.tabManager.getTabs();
        assert.equal(tabs.length, 2);
        tabs.forEach((tab, index) => {
            editor.app.tabManager.switchToTab(index);
            assert.deepEqual(editor.zoneNames(), [tab.sourceName[0]]);
        });
    }
});

test('closing a tab with unsaved changes asks first, and keeps it on cancel', async () => {
    const editor = createEditor({ answers: [false, true] });
    await editor.openMap('a.png');
    editor.addZone();
    await editor.app.tabManager.closeTab(0);
    assert.equal(editor.app.tabManager.getTabs().length, 1);
    await editor.app.tabManager.closeTab(0);
    assert.equal(editor.app.tabManager.getTabs().length, 0);
    assert.equal(editor.asked.length, 2);
});

test('closing the window is stopped while a tab is unsaved', async () => {
    let closed = 0;
    const editor = createEditor({ answers: [false, true], electronAPI: { windowClose: () => { closed++; } } });
    const guard = editor.app.unsavedWorkGuard;
    const tryClose = async () => {
        let blocked = false;
        guard.onBeforeUnload({ preventDefault: () => { blocked = true; } });
        await new Promise(resolve => setImmediate(resolve));
        return blocked;
    };
    await editor.openMap('a.png');
    assert.equal(await tryClose(), false);
    editor.addZone();
    assert.equal(await tryClose(), true);
    assert.equal(closed, 0);
    assert.equal(await tryClose(), true);
    assert.equal(closed, 1);
    assert.equal(await tryClose(), false);
});

test('undo and redo step through single edits, including the first zone', async () => {
    const editor = createEditor();
    const { app } = editor;
    await editor.openMap('a.png');
    const a = editor.addZone('A');
    const b = editor.addZone('B');
    app.zoneManager.deleteZone(a.id);
    app.zoneManager.deleteZone(b.id);

    const seen = [];
    while (app.historyManager.undo()) seen.push(editor.zoneNames().join(''));
    assert.deepEqual(seen, ['B', 'AB', 'A', '']);
    const redone = [];
    while (app.historyManager.redo()) redone.push(editor.zoneNames().join(''));
    assert.deepEqual(redone, ['A', 'AB', 'B', '']);
});

test('style, visibility, rename, paste and reorder are undo steps and mark the tab unsaved', async () => {
    const editor = createEditor();
    const { app } = editor;
    await editor.openMap('a.png');
    const zone = editor.addZone('A');
    editor.addZone('B');
    const edits = {
        style: () => app.zoneManager.updateZone(zone.id, { color: '#123456' }),
        visibility: () => app.layerActions.toggleVisible(app.layerActions.zoneLayers([zone.id])),
        rename: () => app.zoneManager.updateZone(zone.id, { name: 'Renamed' }),
        duplicate: () => app.layerActions.duplicate([zone.id]),
        paste: () => { app.layerActions.copy([zone.id]); app.layerActions.paste(); }
    };
    for (const [name, edit] of Object.entries(edits)) {
        app.tabManager.markActiveTabClean();
        const before = JSON.stringify(app.getEditorState());
        const index = app.historyManager.getHistoryIndex();
        edit();
        assert.equal(app.historyManager.getHistoryIndex(), index + 1, name);
        assert.equal(app.tabManager.getActiveTab().dirty, true, name);
        app.historyManager.undo();
        assert.equal(JSON.stringify(app.getEditorState()), before, name);
        app.historyManager.redo();
    }
});

test('a live drag of a slider is one undo step, and a repeat commit adds none', async () => {
    const editor = createEditor();
    const { app } = editor;
    await editor.openMap('a.png');
    const zone = editor.addZone('A');
    const index = app.historyManager.getHistoryIndex();
    [0.1, 0.2, 0.3].forEach(value => app.zoneManager.updateZone(zone.id, { fillOpacity: value }, { live: true }));
    app.zoneManager.updateZone(zone.id, { fillOpacity: 0.3 });
    app.zoneManager.updateZone(zone.id, { fillOpacity: 0.3 });
    assert.equal(app.historyManager.getHistoryIndex(), index + 1);
});

test('a project loaded before its map lands on the map', async () => {
    const editor = createEditor();
    await editor.loadProject({ zones: [circle('P')], coordinateSystem: { scale: 2, originX: 5, originZ: 6 } });
    await editor.openMap('a.png');
    assert.deepEqual(editor.zoneNames(), ['P']);
    assert.equal(editor.app.coordinateSystem.getSettings().scale, 2);
    assert.equal(editor.app.tabManager.getActiveTab().dirty, false);
    assert.equal(editor.asked.length, 0);
});

test('autosaved work returns to its own map, and asks on a different one', async () => {
    const storage = {};
    const first = createEditor({ storage });
    await first.openMap('a.png');
    first.addZone('Kept');

    const same = createEditor({ storage: { ...storage } });
    await same.openMap('a.png');
    assert.deepEqual(same.zoneNames(), ['Kept']);
    assert.equal(same.app.tabManager.getActiveTab().dirty, true);

    const other = createEditor({ storage: { ...storage }, answers: [false] });
    await other.openMap('b.png');
    assert.equal(other.asked.length, 1);
    assert.deepEqual(other.zoneNames(), []);
    assert.equal(other.app.unsavedWorkGuard.getUnsavedNames().length, 1);
    await other.openMap('a.png');
    assert.deepEqual(other.zoneNames(), ['Kept']);
    assert.equal(other.asked.length, 1);

    const added = createEditor({ storage: { ...storage }, answers: [true] });
    await added.openMap('b.png');
    assert.deepEqual(added.zoneNames(), ['Kept']);
});

test('the unsaved marker clears only when the file was written', async () => {
    const results = [{ saved: false }, new Error('disk full'), { saved: true }];
    const editor = createEditor({
        electronAPI: { saveProjectFile: async () => {
            const result = results.shift();
            if (result instanceof Error) throw result;
            return result;
        } }
    });
    await editor.openMap('a.png');
    editor.addZone();
    const states = [];
    for (let i = 0; i < 3; i++) {
        await editor.app.projectManager.saveProject();
        states.push(editor.app.tabManager.getActiveTab().dirty);
    }
    assert.deepEqual(states, [true, true, false]);
});

test('calibration belongs to one map, not to every map of that size', async () => {
    const storage = {};
    const editor = createEditor({ storage });
    const { app } = editor;
    await editor.openMap('a.edds');
    app.coordinateSystem.setSettings({ scale: 3 });
    app.calibrationService.saveCalibration(app.coordinateSystem.getSettings());

    await editor.openMap('b.png');
    assert.equal(app.coordinateSystem.getSettings().scale, 1);

    const later = createEditor({ storage: { mapOverlay_map_calibration: storage.mapOverlay_map_calibration } });
    await later.openMap('file:///C:/Maps/A.png');
    assert.equal(later.app.coordinateSystem.getSettings().scale, 3);
    later.app.tabManager.getActiveTab().name = 'Renamed';
    assert.equal(later.app.calibrationService.getSavedCalibration().scale, 3);
});

test('an old size-only calibration is suggested but not applied', async () => {
    const editor = createEditor({ storage: { mapOverlay_map_calibration: '{"100x100":{"scale":7,"originX":0,"originZ":0}}' } });
    await editor.openMap('a.png');
    assert.equal(editor.app.coordinateSystem.getSettings().scale, 1);
    assert.match(editor.toasts.join(), /not calibrated.*7\.000/);
});

test('a corrected official calibration replaces the stored official one', async () => {
    const editor = createEditor({ storage: {
        mapOverlay_map_calibration: '{"a|100x100":{"scale":7,"originX":0,"originZ":0,"source":"official"}}'
    } });
    editor.app.officialCalibrationService.setCatalog({ maps: [{ file: 'a.png', calibration: { status: 'verified', scale: 2 } }] });
    await editor.openMap('a.png');
    assert.equal(editor.app.coordinateSystem.getSettings().scale, 2);
});

test('Restart & Install asks before it calls the installer, and guards again if that fails', async () => {
    const order = [];
    const editor = createEditor({ electronAPI: { quitAndInstall: async () => { order.push('install'); } } });
    const source = fs.readFileSync(path.join(__dirname, '..', 'js/services/notification-service.js'), 'utf8');
    const NotificationService = vm.runInContext(`${source}\nNotificationService;`, editor.context);
    const service = Object.create(NotificationService.prototype);
    service.app = editor.app;
    const answers = [false, true];
    editor.app.notificationService.showConfirm = async () => { order.push('ask'); return answers.shift(); };

    await editor.openMap('a.png');
    editor.addZone();
    await service.restartToUpdate();
    assert.deepEqual(order, ['ask'], 'Keep Editing must not reach the installer');
    await service.restartToUpdate();
    assert.deepEqual(order, ['ask', 'ask', 'install']);

    // electron-updater reports a failed start as an error event.
    assert.equal(editor.app.unsavedWorkGuard.approved, true);
    service.setUpdateError('No update filepath provided');
    assert.equal(editor.app.unsavedWorkGuard.approved, false);
});
