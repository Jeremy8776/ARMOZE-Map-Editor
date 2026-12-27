/** Measuring, range rings, and going to a grid reference. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const context = { console, setTimeout: () => 1, clearTimeout() {}, document: { getElementById: () => null } };
context.window = context;
vm.createContext(context);
for (const file of [
    'js/utils.js', 'js/zones/range-rings.js', 'js/zones/marker-catalog.js', 'js/services/project-sanitizer.js', 'js/zones/zone-geometry.js',
    'js/zones/zone-label-utils.js', 'js/services/coordinate-system-service.js', 'js/ui/tab-manager.js', 'js/services/map-measure.js',
    'js/tools/measure-tool.js', 'js/tools/measure-renderer.js', 'js/ui/go-to-place.js'
]) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
const { MapMeasure, RangeRings, MarkerCatalog, MeasureTool, MeasureRenderer, GoToPlace } = context;
const plain = value => JSON.parse(JSON.stringify(value));
const metres = { scale: 2, originX: 0, originZ: 0 };

test('bearings are clockwise from north, in degrees and mils', () => {
    const from = { x: 100, y: 100 };
    const to = (x, y) => MapMeasure.bearing(from, { x, y });
    assert.deepEqual([to(100, 0), to(200, 100), to(100, 200), to(0, 100)], [0, 90, 180, 270]);
    assert.equal(Math.round(to(200, 0)), 45);
    assert.equal(MapMeasure.formatBearing(90), '090° / 1600 mil');
    assert.equal(MapMeasure.formatBearing(359.99), '000° / 0000 mil');
});

test('sizes use metres, then kilometres, and pixels without a scale', () => {
    assert.deepEqual([5.25, 412.4, 2345].map(value => MapMeasure.formatDistance(value)), ['5.3 m', '412 m', '2.35 km']);
    assert.deepEqual([12500, 2500000].map(value => MapMeasure.formatArea(value)), ['12,500 m²', '2.50 km²']);
    assert.equal(MapMeasure.formatDistance(2345, 'px'), '2345 px');
    assert.deepEqual([MapMeasure.unit(true), MapMeasure.unit(false)], ['m', 'px']);
});

test('a zone is described by its real area and edge, a path by its length', () => {
    const describe = (zone, settings = metres) => MapMeasure.describeZone(zone, settings);
    assert.equal(describe({ shape: 'rectangle', x: 0, y: 0, width: 100, height: 50 }), 'Area: 20,000 m², edge 600 m');
    assert.equal(describe({ shape: 'circle', cx: 0, cy: 0, radius: 50 }), 'Area: 31,416 m², edge 628 m');
    const points = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }];
    assert.equal(describe({ shape: 'polygon', points }), 'Area: 2,400 m², edge 240 m');
    assert.equal(describe({ shape: 'polyline', points }), 'Length: 140 m');
    assert.equal(describe({ shape: 'line', x1: 0, y1: 0, x2: 3, y2: 4 }), 'Length: 10 m');
    assert.equal(describe({ shape: 'marker', cx: 0, cy: 0 }), '');
    assert.equal(MapMeasure.describeZone({ shape: 'line', x1: 0, y1: 0, x2: 3, y2: 4 }, { scale: 1 }, 'px'), 'Length: 5.0 px');
});

test('grid references of 4 to 10 digits and typed coordinates are read', () => {
    const at = text => plain(MapMeasure.parsePlace(text));
    assert.deepEqual(at('048 062'), { x: 4850, z: 6250, size: 100 });
    assert.deepEqual(at('048062'), at(' 048-062 '));
    assert.deepEqual(at('04 06'), { x: 4500, z: 6500, size: 1000 });
    assert.deepEqual(at('0485 0621'), { x: 4855, z: 6215, size: 10 });
    assert.deepEqual(at('04851 06212'), { x: 4851.5, z: 6212.5, size: 1 });
    assert.deepEqual(at('4850, 6210.5'), { x: 4850, z: 6210.5, size: 0 });
    assert.deepEqual(at('x 4850 z -20'), { x: 4850, z: -20, size: 0 });
    for (const bad of ['', '048', '048 06', 'abc', '1 2', '123456 123456', null]) assert.equal(MapMeasure.parsePlace(bad), null, String(bad));
    assert.equal(MapMeasure.formatGrid({ x: 4851, z: 6212 }), '048 062');
    assert.equal(MapMeasure.formatGrid({ x: -1, z: 5 }), '');
});

function measureTool(zoom = 1) {
    return new MeasureTool({ zoom, snapToGrid: point => point, requestRender() {} });
}

test('a measurement follows the pointer, ends on Enter, and the next click starts a new one', () => {
    const tool = measureTool();
    assert.equal(tool.measurement, null);
    tool.onDown({ x: 0, y: 0 });
    tool.onMove({ x: 50, y: 0 });
    assert.equal(tool.measurement.points.length, 2);
    tool.onDown({ x: 50, y: 0 });
    tool.finishShape();
    tool.onMove({ x: 900, y: 900 });
    assert.deepEqual(plain(tool.measurement), { points: [{ x: 0, y: 0 }, { x: 50, y: 0 }], closed: false });
    tool.onDown({ x: 7, y: 7 });
    assert.equal(tool.drawingPoints.length, 1);
    tool.cancel();
    assert.equal(tool.measurement, null);
});

test('clicking the first point again closes the shape, and a double-click adds no extra point', () => {
    const closed = measureTool();
    [[0, 0], [100, 0], [100, 100], [3, 3]].forEach(([x, y]) => closed.onDown({ x, y }));
    assert.deepEqual([closed.closed, closed.drawingPoints.length], [true, 3]);

    const path = measureTool();
    [[0, 0], [100, 0], [100, 0]].forEach(([x, y]) => path.onDown({ x, y }));
    path.onDoubleClick();
    assert.equal(path.drawingPoints.length, 2);

    const single = measureTool();
    single.onDown({ x: 0, y: 0 });
    single.finishShape();
    assert.equal(single.measurement, null);
});

/** Records text, and accepts every other canvas call. */
function recorder(texts) {
    return new Proxy({}, {
        get: (target, key) => {
            if (key === 'measureText') return () => ({ width: 50 });
            if (key === 'fillText') return text => texts.push(text);
            return key in target ? target[key] : () => {};
        }
    });
}

test('the drawing shows each leg, the total, and the area when closed', () => {
    const texts = [];
    const core = { ctx: recorder(texts), zoom: 1, mapToScreen: (x, y) => ({ x, y }), coordinateSystem: { getSettings: () => metres } };
    const renderer = new MeasureRenderer(core);
    const points = [{ x: 0, y: 200 }, { x: 0, y: 0 }, { x: 200, y: 0 }];
    renderer.drawMeasurement({ points, closed: false });
    assert.deepEqual(texts, ['400 m  000° / 0000 mil', '400 m  090° / 1600 mil', 'Total 800 m']);
    texts.length = 0;
    renderer.drawMeasurement({ points, closed: true });
    assert.deepEqual(texts.slice(-2), ['Area 80,000 m²', 'Edge 1.37 km']);
    renderer.drawMeasurement(null);
});

test('range rings keep safe values and use the scale of the map', () => {
    assert.deepEqual(plain(RangeRings.list({ ringStep: 500, ringCount: 2 }, 2)), [{ metres: 500, radius: 250 }, { metres: 1000, radius: 500 }]);
    assert.equal(RangeRings.fields({ ringStep: '250', ringCount: 99 }).ringCount, 10);
    for (const bad of [{}, { ringStep: 0, ringCount: 3 }, { ringStep: 500, ringCount: 0 }, { ringStep: 1e9, ringCount: 2 }, { ringStep: 'x', ringCount: 2 }]) {
        assert.deepEqual(plain(RangeRings.list(bad, 1)), []);
    }
    const marker = { shape: 'marker', ringStep: 500, ringCount: 3 };
    assert.equal(MarkerCatalog.fields(marker).ringStep, 500);
    assert.equal(MarkerCatalog.fields({ shape: 'circle', ringStep: 500, ringCount: 3 }).ringStep, undefined);

    const texts = [];
    RangeRings.draw(recorder(texts), { cx: 0, cy: 0, color: '#fff', ...marker }, { unit: 1, metresPerPixel: 2 });
    assert.deepEqual(texts, ['500 m', '1.00 km', '1.50 km']);
});

test('going to a place centres it and marks the square, and refuses one off the map', () => {
    const toasts = [];
    const core = { mapImage: {}, mapWidth: 512, mapHeight: 512, zoom: 0.2, centerOn(point, zoom) { this.at = point; this.zoom = zoom; } };
    const coordinateSystem = new context.CoordinateSystemService(core);
    coordinateSystem.setSettings({ scale: 2, originX: 0, originZ: 0 });
    const app = { core, coordinateSystem, measureRenderer: { mark: null }, requestRender() {}, notificationService: { showToast: text => toasts.push(text) } };
    const go = new GoToPlace(app);

    assert.equal(go.go('002 003'), true);
    assert.deepEqual(plain(core.at), { x: 125, y: 512 - 175 });
    assert.deepEqual([core.zoom, app.measureRenderer.mark.size, app.measureRenderer.mark.label], [1, 50, 'Grid 002 003']);
    go.clearMark();
    assert.equal(app.measureRenderer.mark, null);
    assert.equal(go.go('090 090'), false);
    assert.equal(go.go('hello'), false);
    assert.match(toasts[0], /outside/);
    assert.match(toasts[1], /048 062/);
});
