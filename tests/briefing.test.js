/** Briefing slides: what they keep, how they are laid out, and the PDF file. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createEditor } = require('./helpers/editor-harness');

const root = path.join(__dirname, '..');
const context = { console, TextEncoder };
context.window = context;
vm.createContext(context);
for (const file of [
    'js/utils.js', 'js/zones/range-rings.js', 'js/zones/marker-catalog.js', 'js/services/project-sanitizer.js', 'js/zones/zone-geometry.js',
    'js/services/briefing-model.js', 'js/services/briefing-layout.js', 'js/services/pdf-writer.js', 'js/ui/briefing-ui.js'
]) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
const { BriefingModel, BriefingLayout, PdfWriter, BriefingUI } = context;
const plain = value => JSON.parse(JSON.stringify(value));
const layer = (id, item = {}) => ({ kind: 'zone', id, item: { id, ...item } });

test('a slide takes the visible layers and the visible part of the map', () => {
    const core = {
        mapWidth: 1000, mapHeight: 1000, canvas: { width: 400, height: 200 }, zoom: 1, panX: -900, panY: 50,
        screenToMap(x, y) { return { x: (x - this.panX) / this.zoom, y: (y - this.panY) / this.zoom }; }
    };
    const layers = [layer('a'), layer('b', { visible: false })];
    assert.deepEqual(plain(BriefingModel.capture(layers, core, 'P')), { title: 'P', notes: '', layers: ['a'], view: { x: 900, y: 0, width: 100, height: 150 } });
    assert.equal(BriefingModel.visibleView({ ...core, zoom: 0.1, panX: 10, panY: 10 }), null);
});

test('one slide per group also shows layers without a group', () => {
    const layers = [layer('a', { group: 'Attack' }), layer('b'), layer('c', { group: 'Withdraw' }), layer('d', { group: 'Attack', visible: false })];
    assert.deepEqual(plain(BriefingModel.fromGroups(layers)).map(({ title, layers: ids }) => [title, ids]), [['Attack', ['a', 'b']], ['Withdraw', ['b', 'c']]]);
});

test('a briefing from a file is cleaned', () => {
    const clean = BriefingModel.clean({ title: 'Op\u0000 A', extra: 1, slides: [
        { title: 5, notes: 'one\r\ntwo\u0007', layers: ['ok', '<img>', 3], view: { x: 0, y: 0, width: NaN, height: 5 } }, null, 'x'
    ] });
    assert.deepEqual(plain(clean), { title: 'Op  A', slides: [{ title: '', notes: 'one\ntwo ', layers: ['ok'], view: null }] });
    assert.equal(BriefingModel.clean({ slides: Array(99).fill({}) }).slides.length, 40);
    assert.deepEqual([null, 'x', {}, { slides: [] }].map(value => BriefingModel.clean(value)), [undefined, undefined, undefined, undefined]);
});

test('the briefing comes back with the project and after a restart', async () => {
    const briefing = { title: 'Op', slides: [{ title: 'One', notes: '', layers: ['z1'], view: null }] };
    const zones = [{ id: 'z1', name: 'Z', shape: 'circle', cx: 1, cy: 1, radius: 1 }];
    const editor = createEditor();
    await editor.openMap('a.png');
    await editor.loadProject({ zones, briefing });
    assert.deepEqual(plain(editor.app.tabManager.getActiveTab().briefing), briefing);
    await editor.loadProject({ zones }); // another project without one; nothing to confirm is answered with no
    assert.deepEqual(plain(editor.app.tabManager.getActiveTab().briefing), briefing);

    const first = createEditor();
    await first.loadProject({ zones, briefing }); // before its map is open
    await first.openMap('a.png');
    assert.deepEqual(plain(first.app.tabManager.getActiveTab().briefing), briefing);
    first.app.sessionRecovery.recordActiveMap();

    const restarted = createEditor({ storage: first.storage });
    await restarted.openMap('a.png');
    assert.deepEqual(plain(restarted.app.tabManager.getActiveTab().briefing), briefing);
});

test('the map frame follows the shape of the region and leaves room for the panel', () => {
    for (const [width, height] of [[100, 100], [400, 100], [100, 400]]) {
        const { map, panel } = BriefingLayout.frames('screen', { width, height });
        assert.ok(panel.width >= BriefingLayout.PANEL && map.width > 300);
        assert.equal(Math.round(panel.x + panel.width), BriefingLayout.WIDTH - BriefingLayout.MARGIN);
        const { scale, x, y } = BriefingLayout.fit({ x: 50, y: 0, width, height }, map);
        assert.ok(width * scale <= map.width + 0.001 && height * scale <= map.height + 0.001);
        assert.ok(50 * scale + x >= map.x - 0.001 && y >= map.y - 0.001);
    }
});

test('the scale bar and grid use round numbers that fit', () => {
    assert.deepEqual([1, 3.7, 250, 999, 5000].map(value => BriefingLayout.niceBelow(value)), [1, 2, 200, 500, 5000]);
    assert.deepEqual(plain(BriefingLayout.scaleBar(0.05)), { metres: 2000, width: 100 });
    assert.deepEqual([2, 0.05, 0.0001].map(units => BriefingLayout.gridStep(units)), [100, 1000, 100000]);
    assert.deepEqual(plain(BriefingLayout.gridLines(-150, 1000, 500)), [0, 500, 1000]);
    assert.deepEqual([4800, 12000, -100].map(value => BriefingLayout.gridLabel(value)), ['048', '120', '']);
});

test('the legend groups markers of one kind and says what does not fit', () => {
    const marker = (name, markerType, affiliation) => ({ shape: 'marker', name, markerType, affiliation, color: '#80e0ff', cx: 0, cy: 0 });
    const rows = BriefingLayout.legend([marker('Spawn 1', 'spawn', 'friendly'), { shape: 'circle', name: 'AO' }, marker('Spawn 2', 'spawn', 'friendly'), marker('Alpha', 'hq', 'hostile')]);
    assert.deepEqual(plain(rows.map(({ text }) => text)), ['Spawn, friendly × 2', 'AO', 'Alpha']);
    assert.deepEqual([plain(BriefingLayout.fitLegend([1, 2, 3], 72)), plain(BriefingLayout.fitLegend([1, 2, 3, 4], 72))], [{ rows: [1, 2, 3], hidden: 0 }, { rows: [1, 2], hidden: 2 }]);
    const region = { x: 0, y: 0, width: 10, height: 10 };
    assert.deepEqual([
        { shape: 'circle', cx: 12, cy: 5, radius: 3 }, { shape: 'marker', cx: 12, cy: 5 }, { shape: 'line', x1: -5, y1: 5, x2: 20, y2: 5 }
    ].map(zone => BriefingLayout.isInRegion(zone, region)), [true, false, true]);
});

test('notes wrap by width, keep typed lines, and cut a very long word', () => {
    const wrap = (text, width) => plain(BriefingLayout.wrap(text, width, value => value.length));
    assert.deepEqual(wrap('move to the hill\n\nhold', 9), ['move to', 'the hill', '', 'hold']);
    assert.deepEqual(wrap('a abcdefgh b', 3), ['a', 'abc', 'def', 'gh', 'b']);
});

test('the PDF has a correct index and one page for each slide', () => {
    const page = { jpeg: new Uint8Array([255, 216, 1, 2, 255, 217]), pixelWidth: 4, pixelHeight: 3, width: 842, height: 595 };
    const text = Buffer.from(PdfWriter.write([page, page], 'Op (é)')).toString('latin1');
    assert.match(text, /^%PDF-1\.4\n/);
    assert.match(text, /\/Count 2 \/Kids \[4 0 R 7 0 R\]/);
    assert.match(text, /\/Title <feff004f00700020002800e90029>/);
    const start = Number(/startxref\n(\d+)/.exec(text)[1]);
    const rows = text.slice(start).match(/\d{10} 00000 n /g);
    assert.equal(rows.length, 9);
    rows.forEach((row, index) => assert.ok(text.startsWith(`${index + 1} 0 obj`, Number(row.slice(0, 10)))));
});

test('file names are safe on Windows', () => {
    assert.deepEqual([BriefingUI.fileName('Op: A/B. ', '.pdf'), BriefingUI.fileName('', '.pdf')], ['Op A B.pdf', 'briefing.pdf']);
});

test('the warning about long notes agrees with what is drawn', () => {
    vm.runInContext(fs.readFileSync(path.join(root, 'js/ui/briefing-renderer.js'), 'utf8'), context);
    const drawn = [];
    const ctx = { save() {}, restore() {}, measureText: text => ({ width: text.length }), fillText: text => drawn.push(text) };
    const renderer = new context.BriefingRenderer({ core: { ctx, mapWidth: 100, mapHeight: 100 } });
    const { panel } = BriefingLayout.frames('screen', { x: 0, y: 0, width: 100, height: 100 });
    for (const legendRows of [0, 3, 9]) {
        renderer.legendZones = () => [];
        const { legend } = BriefingLayout;
        BriefingLayout.legend = () => Array(legendRows).fill({});
        const fits = [];
        for (let count = 1; count < 40; count++) {
            const notes = Array(count).fill('x').join('\n');
            drawn.length = 0;
            renderer.drawNotes(ctx, notes, panel, panel.y, panel.y + panel.height - context.BriefingRenderer.SCALE_HEIGHT, legendRows);
            const isWhole = !drawn.at(-1).includes('…');
            assert.equal(renderer.notesFit({ notes }, 'screen'), isWhole, `${count} lines, ${legendRows} legend rows`);
            fits.push(isWhole);
        }
        BriefingLayout.legend = legend;
        assert.ok(fits[0] && !fits.at(-1));
    }
});
