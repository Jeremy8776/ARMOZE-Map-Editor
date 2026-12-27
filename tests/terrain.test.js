/** Height map files, contours, shading, line of sight, and where a height map lies on the map. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const storage = {};
const context = {
    console, Blob, DecompressionStream,
    localStorage: { getItem: key => storage[key] ?? null, setItem: (key, value) => { storage[key] = value; } }
};
context.window = context;
vm.createContext(context);
for (const file of [
    'js/utils.js', 'js/services/coordinate-system-service.js', 'js/services/calibration-service.js', 'js/ui/tab-manager.js',
    'js/services/map-measure.js', 'js/services/height-map.js', 'js/services/terrain-analysis.js', 'js/services/terrain-store.js',
    'js/services/terrain-service.js', 'js/tools/sight-tool.js', 'js/tools/sight-renderer.js', 'js/ui/terrain-ui.js', 'js/ui/terrain-renderer.js'
]) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
const { HeightMap, TerrainAnalysis, TerrainService, SightTool, SightRenderer, TerrainUI, TerrainRenderer } = context;
const plain = value => JSON.parse(JSON.stringify(value));

const asc = (rows, header = {}) => {
    const lines = { ncols: rows[0].length, nrows: rows.length, xllcorner: 0, yllcorner: 0, cellsize: 10, NODATA_value: -9999, ...header };
    const text = `${Object.entries(lines).map(([key, value]) => `${key} ${value}`).join('\r\n')}\r\n${rows.map(row => row.join(' ')).join('\r\n')}\r\n`;
    return new TextEncoder().encode(text).buffer;
};
const grid = (cols, rows, height) => new HeightMap(cols, rows, Float32Array.from({ length: cols * rows }, (_, index) => height(index % cols, Math.floor(index / cols))));

/** A 16-bit greyscale PNG whose rows use the given filters. */
function png(rows, { depth = 16, filters = [] } = {}) {
    const chunk = (type, data) => {
        const out = Buffer.alloc(12 + data.length);
        out.writeUInt32BE(data.length, 0);
        out.write(type, 4, 'latin1');
        data.copy(out, 8);
        return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(rows[0].length, 0);
    header.writeUInt32BE(rows.length, 4);
    header[8] = depth;
    const plainRows = rows.map(row => Buffer.concat(row.map(value => Buffer.from([value >> 8, value & 255]))));
    const body = plainRows.map((bytes, row) => {
        const filter = filters[row] || 0;
        return Buffer.from([filter, ...bytes.map((value, at) => {
            const left = at >= 2 ? bytes[at - 2] : 0;
            const up = row ? plainRows[row - 1][at] : 0;
            const corner = row && at >= 2 ? plainRows[row - 1][at - 2] : 0;
            const estimate = left + up - corner;
            const paeth = [left, up, corner].reduce((best, next) => (Math.abs(estimate - next) < Math.abs(estimate - best) ? next : best));
            return (value - [0, left, up, (left + up) >> 1, paeth][filter]) & 255;
        })]);
    });
    const file = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat(body))), chunk('IEND', Buffer.alloc(0))]);
    return new Uint8Array(file).buffer;
}

test('an ASC file gives heights, its place in the world, and gaps', async () => {
    const { map, relative } = await HeightMap.parse('t.ASC', asc([[1.5, -2], ['3e1', -9999]], { xllcorner: 100, yllcorner: 200 }));
    assert.equal(relative, false);
    assert.deepEqual([...map.data], [1.5, -2, 30, NaN]);
    assert.deepEqual([map.min, map.max], [-2, 30]);
    assert.deepEqual(plain(map.world), { x: 100, z: 200, cell: 10, width: 20, depth: 20 });
    await assert.rejects(HeightMap.parse('t.asc', asc([[1, 2]], { nrows: 3 })), /stops early/);
    await assert.rejects(HeightMap.parse('t.asc', asc([[1, 2]], { ncols: 1e9 })), /between 2 and/);
    await assert.rejects(HeightMap.parse('t.txt', asc([[1, 2], [3, 4]])), /Choose a height map/);
});

test('a 16-bit PNG keeps every step, whatever row filter it uses', async () => {
    const rows = [[0, 300, 65535], [1, 301, 700], [2, 90, 5], [40000, 3, 9], [257, 256, 255]];
    const { map, relative } = await HeightMap.parse('t.png', png(rows, { filters: [1, 2, 3, 4, 0] }));
    assert.equal(relative, true);
    assert.deepEqual([...map.data], rows.flat());
    const metres = map.withRange(-10, 90);
    assert.deepEqual([metres.min, metres.max], [-10, 90]);
    assert.throws(() => map.withRange(5, 5), /highest/);
    await assert.rejects(HeightMap.parse('t.png', png(rows, { depth: 8 })), /16 bits/);
    await assert.rejects(HeightMap.parse('t.png', png(rows).slice(0, 60)), /incomplete|damaged/);
});

test('heights between samples are blended, and unknown outside', () => {
    const map = grid(2, 1, x => x * 10);
    assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(u => map.heightAt(u, 0.5)), [0, 0, 5, 10, 10]);
    assert.ok(Number.isNaN(map.heightAt(1.01, 0.5)));
});

test('contours lie at their height, and blocks join without gaps', () => {
    const slope = grid(9, 5, x => x * 10);
    const lines = TerrainAnalysis.contours(slope, 25, { col: 0, row: 0, cols: 8, rows: 8 });
    assert.deepEqual([...lines.keys()], [1, 2, 3]);
    assert.ok(lines.get(1).every((value, index) => index % 2 || value === 3)); // 25 m is 2.5 samples in, from the middle of the first
    const halves = [0, 4].map(col => TerrainAnalysis.contours(slope, 25, { col, row: 0, cols: 4, rows: 8 }));
    const count = map => [...map.values()].reduce((sum, list) => sum + list.length, 0);
    assert.equal(count(halves[0]) + count(halves[1]), count(lines));

    const hill = grid(21, 21, (x, y) => 100 - Math.hypot(x - 10, y - 10) * 10);
    const ring = TerrainAnalysis.contours(hill, 47, { col: 0, row: 0, cols: 20, rows: 20 }).get(1);
    for (let at = 0; at < ring.length; at += 2) assert.ok(Math.abs(Math.hypot(ring[at] - 10.5, ring[at + 1] - 10.5) - 5.3) < 0.2);
    // Closed: every end is shared by exactly two pieces.
    const ends = {};
    for (let at = 0; at < ring.length; at += 2) ends[[ring[at].toFixed(4), ring[at + 1].toFixed(4)]] = (ends[[ring[at].toFixed(4), ring[at + 1].toFixed(4)]] || 0) + 1;
    assert.ok(Object.values(ends).every(number => number === 2));

    const saddle = TerrainAnalysis.contours(grid(2, 2, (x, y) => (x === y ? 10 : 0)), 6, { col: 0, row: 0, cols: 1, rows: 1 });
    assert.equal(saddle.get(1).length, 8);
    assert.equal(TerrainAnalysis.contours(grid(2, 2, x => (x ? NaN : 5)), 1, { col: 0, row: 0, cols: 1, rows: 1 }).size, 0);
    assert.deepEqual([[0, 375], [-10, 40], [0, 9000]].map(range => TerrainAnalysis.autoInterval(...range)), [20, 2, 500]);
});

test('relief is dark away from the light, and slope colours follow steepness', () => {
    const at = (map, mode, cell = 10) => [...TerrainAnalysis.shade(map, mode, cell).pixels.slice(4 * 4, 5 * 4)];
    assert.equal(at(grid(3, 3, () => 5), 'relief')[3], 0);
    const [red, , , dark] = at(grid(3, 3, (x, y) => -(x + y) * 5), 'relief'); // falls to the south-east
    assert.ok(red === 0 && dark > 0);
    assert.equal(at(grid(3, 3, (x, y) => (x + y) * 5), 'relief')[0], 255);
    assert.equal(at(grid(3, 3, x => x * 2), 'slope')[3], 0);
    assert.deepEqual(at(grid(3, 3, x => x * 10), 'slope').slice(0, 3), [230, 50, 50]); // 45 degrees
});

test('a ridge hides the ground behind it, unless the target is tall enough', () => {
    const heightAt = ({ x }) => (x > 45 && x < 55 ? 20 : 0);
    const look = (extra = {}) => TerrainAnalysis.lineOfSight({ x: 0, y: 0 }, { x: 100, y: 0 }, { heightAt, metres: 2, eye: 2, target: 2, steps: 100, ...extra });
    const hidden = look();
    assert.deepEqual([hidden.visible, hidden.distance, hidden.blockedAt], [false, 200, 0.46]);
    assert.equal(hidden.samples[20].visible, true);
    assert.equal(hidden.samples[80].visible, false);
    assert.equal(look({ target: 60 }).visible, true);
    assert.equal(look({ eye: 60 }).visible, true);
    assert.equal(look({ heightAt: ({ x }) => (x > 90 ? NaN : 0) }), null);
    assert.deepEqual(plain(SightRenderer.runs([{ t: 0, visible: true }, { t: 0.5, visible: true }, { t: 0.7, visible: false }, { t: 1, visible: false }])),
        [{ from: 0, to: 0.5, visible: true }, { from: 0.5, to: 1, visible: false }]);
});

function service({ calibrated = true, world = null, saved = null } = {}) {
    const tab = { image: { width: 100, height: 100 }, sourceName: 'm.png', calibrated };
    const core = { mapWidth: 100, mapHeight: 100, zoom: 1, requestRender() {} };
    const store = { saved, async load() { return this.saved; }, async save(key, value) { this.saved = value; }, async remove() { this.saved = null; } };
    const app = { core, requestRender() {}, tabManager: { getActiveTab: () => tab, isCalibrated: () => tab.calibrated } };
    app.coordinateSystem = new context.CoordinateSystemService(core);
    if (calibrated) app.coordinateSystem.setSettings({ scale: 2, originX: 1000, originZ: 0 });
    const map = grid(10, 10, x => x);
    map.world = world;
    app.terrain = new TerrainService(app, store);
    return { app, tab, store, map, terrain: app.terrain };
}

test('a height map lies at its world place, or over the whole map when that makes no sense', async () => {
    const world = { x: 1050, z: 50, cell: 10, width: 100, depth: 100 };
    const right = service({ world });
    await right.terrain.setForTab(right.tab, { name: 'a.asc', map: right.map });
    assert.deepEqual(plain(right.terrain.rect()), { x: 25, y: 25, width: 50, height: 50, byWorld: true });
    assert.ok(Number.isNaN(right.terrain.heightAt({ x: 10, y: 10 })));
    assert.equal(Math.round(right.terrain.heightAt({ x: 74, y: 50 })), 9);

    for (const options of [{ world: { ...world, x: 500000 } }, { world, calibrated: false }, {}]) {
        const { terrain, tab, map } = service(options);
        await terrain.setForTab(tab, { name: 'a.asc', map });
        assert.deepEqual(plain(terrain.rect()), { x: 0, y: 0, width: 100, height: 100, byWorld: false });
    }
});

test('a saved height map comes back once, and never replaces a newer import', async () => {
    const { terrain, tab, map } = service({ saved: { name: 'saved.asc', map: null } });
    await terrain.tabShown(tab);
    assert.equal(tab.terrain.name, 'saved.asc');

    const late = service({ saved: { name: 'saved.asc' } });
    const loading = late.terrain.tabShown(late.tab);
    late.tab.terrain = { name: 'new.asc', map };
    await loading;
    assert.equal(late.tab.terrain.name, 'new.asc');

    const broken = service();
    broken.store.save = async () => { throw new Error('full'); };
    const warn = console.warn;
    console.warn = () => {};
    assert.equal(await broken.terrain.setForTab(broken.tab, { name: 'x', map }), false);
    console.warn = warn;
    assert.equal(broken.tab.terrain.name, 'x');
});

test('terrain settings are checked, and the range prompt reads two numbers', () => {
    assert.deepEqual(plain(TerrainService.normalizeSettings({ interval: '25', shading: 'evil', strength: 900, eye: '', contours: false })),
        { contours: false, interval: 25, shading: 'none', strength: 50, eye: 1.7, target: 1.7 });
    assert.deepEqual(['-20, 375', '0 to 80', '5 100 m', '9, 2', 'high'].map(text => plain(TerrainUI.parseRange(text))), [[-20, 375], [0, 80], [5, 100], null, null]);
    assert.deepEqual([4, 1.5, 0.1].map(pixels => TerrainRenderer.stepFor(pixels)), [1, 2, 32]);
});

test('the sight tool takes an observer, then a target, then starts again', () => {
    const calls = [];
    const tool = new SightTool({ zoom: 1, requestRender() {} }, (...ends) => { calls.push(ends); return 'result'; });
    assert.equal(tool.sight, null);
    tool.onDown({ x: 0, y: 0 });
    assert.equal(tool.sight.result, null);
    tool.onDown({ x: 1, y: 0 }); // the second press of a double-click
    assert.equal(tool.done, false);
    tool.onMove({ x: 50, y: 0 });
    assert.equal(tool.sight.result, 'result');
    tool.onDown({ x: 60, y: 0 });
    tool.onMove({ x: 90, y: 0 });
    assert.equal(tool.sight.to.x, 60);
    tool.onDown({ x: 5, y: 5 });
    assert.deepEqual(plain([tool.from, tool.to]), [{ x: 5, y: 5 }, null]);
});

test('a small file that claims a huge grid is refused before memory is reserved', () => {
    const sizes = [];
    const real = vm.runInContext('Float32Array', context);
    const bytes = asc([[1, 2]], { ncols: 16000, nrows: 16000 });
    context.Float32Array = class extends real { constructor(size) { sizes.push(size); super(1); } };
    try {
        assert.throws(() => HeightMap.parseAsc(new Uint8Array(bytes)), /stops early/);
    } finally {
        context.Float32Array = real;
    }
    assert.deepEqual(sizes, []);
});
