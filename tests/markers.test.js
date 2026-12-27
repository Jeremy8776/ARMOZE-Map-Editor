/**
 * Mission markers and routes: placing, drawing, projects, exports and reading
 * back. The Workbench side was also run in Workbench 1.9 in the MpTest world.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** Braces in code, not in the text of a string. */
const count = (script, brace) => script.replace(/"[^"\n]*"/g, '').split(brace).length;

const root = path.join(__dirname, '..');
const context = { console, TextEncoder, structuredClone, document: { getElementById: () => null } };
context.window = context;
vm.createContext(context);
for (const file of [
    'js/constants.js', 'js/utils.js', 'js/zones/range-rings.js', 'js/zones/marker-catalog.js', 'js/zones/marker-symbols.js', 'js/services/project-sanitizer.js',
    'js/zones/zone-geometry.js', 'js/zones/zone-label-utils.js', 'js/zones/zone-label-renderer.js', 'js/zones/zone-shape-painter.js',
    'js/tools/marker-tools.js', 'js/services/coordinate-system-service.js', 'js/services/map-measure.js', 'js/services/workbench-plugin-template.js',
    'js/services/workbench-plugin-generator.js', 'js/services/workbench-reader-template.js', 'js/services/world-zone-reader.js',
    'js/services/zone-runtime-template.js', 'js/services/script-generator.js', 'js/export-handler.js', 'js/ui/zone-coordinate-editor.js'
]) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
const { MarkerCatalog, MarkerSymbols, ZoneGeometry, WorkbenchPluginGenerator: Generator, WorldZoneReader: Reader } = context;

const plain = value => JSON.parse(JSON.stringify(value));
const JEEP = 'Prefabs/Vehicles/Wheeled/M151A2/M151A2.et';
const WAYPOINT = 'Prefabs/AI/Waypoints/AIWaypoint_Patrol.et';
const marker = (extra = {}) => ({
    id: 'm1', name: 'Jeep', labelText: 'Jeep', shape: 'marker', markerType: 'vehicle', affiliation: 'hostile', prefab: JEEP,
    color: '#ff8080', cx: 100, cy: 312, ...extra
});
const route = (extra = {}) => ({
    id: 'r1', name: 'Patrol 1', labelText: 'Patrol 1', shape: 'polyline', routeType: 'patrol', prefab: WAYPOINT, color: '#ffffff',
    points: [{ x: 20, y: 412 }, { x: 60, y: 392 }, { x: 90, y: 292 }], ...extra
});
function coordinates() {
    const service = new context.CoordinateSystemService({ mapWidth: 512, mapHeight: 512 });
    service.setSettings({ scale: 0.5, originX: 0, originZ: 0 });
    return service;
}
const plugin = zones => Generator.generate(zones.map(zone => coordinates().transformZone(zone)), { mapName: 'demo.png' });

/** A tool with a manager that only records what was created. */
function toolWith(Tool, zones = []) {
    const core = { zoom: 1, snapToGrid: point => point, requestRender() {} };
    const manager = { getZones: () => zones, createZone: (shape, fields) => zones.push({ shape, ...fields }) };
    return { tool: new Tool(core, manager), zones };
}

test('one click places a marker, and the next one copies its type and side', () => {
    const { tool, zones } = toolWith(context.MarkerTool);
    tool.onDown({ x: 5, y: 6 });
    assert.deepEqual([zones[0].shape, zones[0].name, zones[0].cx, zones[0].cy], ['marker', 'Objective 1', 5, 6]);
    Object.assign(zones[0], { markerType: 'armour', affiliation: 'hostile', prefab: JEEP });
    tool.onDown({ x: 7, y: 8 });
    assert.deepEqual([zones[1].name, zones[1].markerType, zones[1].affiliation, zones[1].color, zones[1].prefab], ['Armour 1', 'armour', 'hostile', '#ff8080', '']);
});

test('a route needs two points and ignores the extra press of a double-click', () => {
    const { tool, zones } = toolWith(context.RouteTool);
    tool.onDown({ x: 0, y: 0 });
    tool.onDoubleClick();
    assert.equal(zones.length, 0);
    for (const point of [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 51, y: 1 }]) tool.onDown(point);
    tool.finishShape();
    assert.deepEqual(plain([zones[0].shape, zones[0].routeType, zones[0].points]), ['polyline', 'patrol', [{ x: 0, y: 0 }, { x: 50, y: 0 }]]);
    assert.equal(tool.drawingPoints.length, 0);
});

test('a marker is clicked by its size on screen, at any zoom', () => {
    for (const zoom of [0.1, 1, 5]) {
        const near = { x: 100 + 15 / zoom, y: 312 }, far = { x: 100 + 25 / zoom, y: 312 };
        assert.equal(ZoneGeometry.contains(marker(), near, 1 / zoom), true);
        assert.equal(ZoneGeometry.contains(marker(), far, 1 / zoom), false);
    }
});

/** Canvas stand-in that records calls. */
function recorder() {
    const calls = [];
    const ctx = new Proxy({ calls, measureText: () => ({ width: 40 }) }, {
        get: (target, key) => (key in target ? target[key] : (...args) => { calls.push([key, ...args]); }),
        set: (target, key, value) => { target[key] = value; return true; }
    });
    return ctx;
}

test('every type and side draws, at the same screen size in the editor and the export', () => {
    for (const markerType of Object.keys(MarkerCatalog.TYPES)) {
        assert.equal(typeof MarkerSymbols.SIGNS[markerType], 'function', markerType);
        for (const affiliation of Object.keys(MarkerCatalog.AFFILIATIONS)) {
            const ctx = recorder();
            context.ZoneShapePainter.draw(ctx, marker({ markerType, affiliation }), { unit: 4 });
            assert.deepEqual(ctx.calls.filter(([name]) => name === 'scale'), [['scale', 4, 4]]);
            assert.equal(ctx.calls.filter(([name]) => name === 'save').length, ctx.calls.filter(([name]) => name === 'restore').length);
        }
    }
});

test('a marker label sits under the symbol and a phase line is named at both ends', () => {
    const core = { zoom: 2, ctx: null };
    const labels = new context.ZoneLabelRenderer(core, () => ({ width: 40 }));
    const layout = labels.getLabelLayout(marker(), null);
    assert.equal(layout.centerX, 100);
    assert.ok(layout.boxY >= 312 + MarkerSymbols.HALF_HEIGHT / 2, 'the label must not cover the symbol');
    assert.equal(labels.getActiveLabelMode(marker({ borderLabelMode: 'repeat' })), 'floating');

    const ctx = recorder();
    labels.drawZoneLabel(route({ routeType: 'phase', labelText: 'GOLD', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }), ctx);
    assert.deepEqual(ctx.calls.filter(([name]) => name === 'fillText').map(call => call[1]), ['PL GOLD', 'PL GOLD']);
    const [left, right] = ctx.calls.filter(([name]) => name === 'translate').map(call => call[1]);
    assert.ok(left < 0 && right > 100);
});

test('a patrol shows its direction and other routes do not', () => {
    const arrows = (routeType) => {
        const ctx = recorder();
        context.ZoneShapePainter.draw(ctx, route({ routeType }));
        return ctx.calls.filter(([name]) => name === 'closePath').length;
    };
    assert.deepEqual([arrows('patrol'), arrows('plain'), arrows('phase')], [2, 0, 0]);
});

test('project files keep good markers and make bad fields safe', () => {
    const [good, bad, line] = context.ProjectSanitizer.zones([
        marker(), marker({ id: 'm2', markerType: 'constructor', affiliation: 5, prefab: 'x"); Evil("' }), route()
    ]);
    assert.deepEqual([good.shape, good.markerType, good.affiliation, good.prefab], ['marker', 'vehicle', 'hostile', JEEP]);
    assert.deepEqual([bad.markerType, bad.affiliation, bad.prefab], ['objective', 'friendly', '']);
    assert.deepEqual([line.shape, line.routeType, line.prefab], ['polyline', 'patrol', WAYPOINT]);
    assert.equal(context.ProjectSanitizer.zones([marker({ cx: null })]).length, 0);
});

test('prefab paths are accepted in the forms Workbench copies them', () => {
    const guid = '{0123456789ABCDEF}';
    assert.equal(MarkerCatalog.cleanPrefab(` "${guid}Prefabs\\My Mod\\Thing (1).et" `), `${guid}Prefabs/My Mod/Thing (1).et`);
    assert.equal(MarkerCatalog.cleanPrefab(`${guid}${JEEP}`), JEEP);
    for (const wrong of ['', 'Prefabs/Thing', '{12}Prefabs/a.et', 'a\nb.et', null]) assert.equal(MarkerCatalog.cleanPrefab(wrong), '');
});

test('the plugin places prefabs, waypoints and lines, without triggers', () => {
    const script = plugin([marker(), marker({ id: 'm2', name: 'Plan', prefab: '' }), route(), route({ id: 'r2', routeType: 'phase' })]);
    const key = Generator.hashKey('m1');
    assert.ok(script.includes(`ImportMarker("Jeep", "${key}", 50.00, 100.00, "${JEEP}");`));
    assert.doesNotMatch(script, /"Plan"/);
    assert.ok(script.includes(`ImportRoute("Patrol_1", "${Generator.hashKey('r1')}", points, "${WAYPOINT}");`));
    assert.ok(script.includes(`ImportRoute("Patrol_1", "${Generator.hashKey('r2')}", points, "");`), 'only a patrol has waypoints');
    assert.doesNotMatch(script, /^\t\tImportZone\("/m);
    assert.equal(count(script, '{'), count(script, '}'));
});

test('the game script lists markers apart from the zones', () => {
    const handler = new context.ExportHandler(null, null, null, null, null, coordinates());
    const script = handler.buildEnfusionScript(handler.prepareZones([marker({ name: 'Say "Hi"' }), route()]));
    assert.ok(script.includes(`m_Markers.Insert(new ARMOZE_MarkerDefinition("Say \\"Hi\\"", "vehicle", "hostile", "${JEEP}", Vector(50.00, 0, 100.00)));`));
    assert.equal((script.match(/m_Zones\.Insert\(zone\)/g) || []).length, 1);
    assert.ok(script.includes('zone.m_sRoute = "patrol";'));
});

/** What the reader plugin writes for a marker and a route. */
const named = (id, name, ending) => `${name}_ARMOZE_${Generator.hashKey('demo.png')}_${Generator.hashKey(id)}${ending}`;
const read = (entities, zones) => Reader.plan(Reader.parse(JSON.stringify({
    format: 'armoze-world-zones', version: 1, world: '', selection: false, terrain: [[0, 0], [256, 256]], entities
})), zones, coordinates(), 'demo.png');
const POINT = { name: named('m1', 'Jeep', '_point'), kind: 'point', center: [50, 100], prefab: `{F649585ABB3706C4}${JEEP}` };
const LINE = { name: named('r1', 'Patrol_1', '_outline'), kind: 'shape', closed: false, points: [[10, 50], [30, 60], [45, 110]] };

test('markers and routes that did not move read back as the same', () => {
    const result = read([POINT, LINE], [marker(), route(), marker({ id: 'm3', prefab: '' })]);
    assert.deepEqual(plain(result), { updates: [], additions: [], unchanged: 2, otherMap: 0, notInWorld: 0 });
});

test('a marker moved in Workbench moves on the map and keeps its settings', () => {
    const [moved] = read([{ ...POINT, center: [60, 90] }], [marker()]).updates;
    assert.deepEqual([moved.cx, moved.cy, moved.markerType, moved.affiliation, moved.prefab], [120, 332, 'vehicle', 'hostile', JEEP]);
});

test('a deleted marker and route come back as what they were', () => {
    const [point, line] = read([POINT, { ...LINE, points: LINE.points.slice(0, 2) }], []).additions;
    assert.deepEqual([point.shape, point.markerType, point.prefab, point.workbenchKey], ['marker', 'vehicle', JEEP, Generator.hashKey('m1')]);
    assert.deepEqual([line.shape, line.routeType, line.points.length], ['polyline', 'plain', 2]);
});

test('exact coordinates move a marker', () => {
    const updates = context.ZoneCoordinateEditor.getMapUpdates('marker', { centerX: 50, centerZ: 100 }, coordinates());
    assert.deepEqual(plain(updates), { cx: 100, cy: 312 });
});
