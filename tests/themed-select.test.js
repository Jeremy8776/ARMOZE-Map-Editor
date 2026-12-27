const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadThemedSelect() {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js/ui/themed-select.js'), 'utf8');
    const context = { module: { exports: {} }, window: {}, console };
    vm.runInNewContext(`${source}\nmodule.exports = ThemedSelect;`, context);
    return context.module.exports;
}

test('ThemedSelect keyboard navigation skips disabled options and wraps', () => {
    const ThemedSelect = loadThemedSelect();
    const options = [
        { disabled: false },
        { disabled: true },
        { disabled: false },
        { disabled: false }
    ];

    assert.equal(ThemedSelect.getNextEnabledIndex(options, 0, 1), 2);
    assert.equal(ThemedSelect.getNextEnabledIndex(options, 3, 1), 0);
    assert.equal(ThemedSelect.getNextEnabledIndex(options, 0, -1), 3);
});

test('ThemedSelect typeahead matches visible option labels', () => {
    const ThemedSelect = loadThemedSelect();
    const options = [
        { label: 'Custom (Unsaved)', disabled: false },
        { label: 'BLUFOR', disabled: false },
        { label: 'OPFOR', disabled: false },
        { label: 'Safe Zone', disabled: false }
    ];

    assert.equal(ThemedSelect.findTypeaheadIndex(options, 'bl'), 1);
    assert.equal(ThemedSelect.findTypeaheadIndex(options, 'safe'), 3);
    assert.equal(ThemedSelect.findTypeaheadIndex(options, 'missing'), -1);
});

test('all app dropdowns are routed through the themed select surface', () => {
    const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '..', 'js/app.js'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'css/controls.css'), 'utf8');

    assert.match(index, /css\/controls\.css/);
    assert.match(index, /js\/ui\/themed-select\.js/);
    assert.match(app, /new ThemedSelect/);
    assert.match(app, /themedSelect\.init\(\)/);
    assert.match(css, /\.themed-select__popup/);
    assert.match(css, /\.themed-select__option\.is-selected/);
    assert.match(css, /\.themed-select__native/);
});

test('ThemedSelect ignores the mutations its own sync causes', () => {
    // Regression: newer Chromium reports unchanged writes, so the observer
    // re-triggered itself without end and froze the editor on start.
    const source = fs.readFileSync(path.join(__dirname, '..', 'js/ui/themed-select.js'), 'utf8');
    let pending = [];
    let notify = null;
    class FakeObserver {
        constructor(callback) { notify = callback; }
        observe() {}
        takeRecords() { const records = pending; pending = []; return records; }
    }
    const context = { module: { exports: {} }, window: {}, console, MutationObserver: FakeObserver, Element: class {}, document: { body: {} } };
    vm.runInNewContext(`${source}\nmodule.exports = ThemedSelect;`, context);
    const themed = new context.module.exports();
    const record = { addedNodes: [], target: { closest: () => ({}) } };
    let syncs = 0;
    themed.syncAll = () => { syncs += 1; pending.push(record); };
    themed.observeDocument();

    pending.push(record);
    for (let turn = 0; pending.length && turn < 10; turn += 1) {
        const records = pending;
        pending = [];
        notify(records);
    }
    assert.equal(syncs, 1);
});
