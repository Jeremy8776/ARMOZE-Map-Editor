/**
 * Reading zones back from Workbench. The sample file has the form the reader
 * plugin wrote in Workbench 1.9 for the MpTest world.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { MOD_FILES, WORLD_ZONES_FILE, readWorldZones, sendScripts } = require('../mod-target');

const root = path.join(__dirname, '..');
const context = { console, TextEncoder, structuredClone, document: { getElementById: () => null } };
context.window = context;
vm.createContext(context);
for (const file of [
    'js/utils.js', 'js/zones/range-rings.js', 'js/zones/marker-catalog.js', 'js/services/project-sanitizer.js', 'js/zones/zone-geometry.js', 'js/services/coordinate-system-service.js',
    'js/services/calibration-service.js', 'js/services/workbench-plugin-template.js', 'js/services/workbench-plugin-generator.js',
    'js/services/workbench-reader-template.js', 'js/services/world-zone-reader.js', 'js/ui/world-zones-ui.js'
]) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
vm.runInContext('window.ProjectSanitizer = ProjectSanitizer;', context);
const { WorldZoneReader: Reader, WorkbenchPluginGenerator: Generator, WorkbenchReaderTemplate, ZoneGeometry, WorldZonesUI } = context;

const MAP = 'demo.png';
const plain = value => JSON.parse(JSON.stringify(value));

function coordinates() {
    const service = new context.CoordinateSystemService({ mapWidth: 512, mapHeight: 512 });
    service.setSettings({ scale: 0.5, originX: 0, originZ: 0 });
    return service;
}

const ZONES = [
    { id: 'c', name: 'Red Base', labelText: 'Red Base', shape: 'circle', cx: 240, cy: 252, radius: 50 },
    { id: 'r', name: 'Blue Box', shape: 'rectangle', x: 120, y: 352, width: 80, height: 40 },
    { id: 'l', name: 'MSR', shape: 'line', x1: 100, y1: 412, x2: 180, y2: 272, points: [{ x: 100, y: 412 }, { x: 180, y: 272 }] },
    { id: 'p', name: 'Tri', shape: 'polygon', points: [{ x: 200, y: 392 }, { x: 280, y: 392 }, { x: 240, y: 312 }] }
];

/** What the reader plugin writes for these zones after an import. */
function worldFile(zones = ZONES, extra = []) {
    const service = coordinates();
    const entities = zones.flatMap(zone => {
        const world = Generator.describeZone(service.transformZone(zone));
        const name = `${world.name}_ARMOZE_${Generator.hashKey(MAP)}_${world.key}`;
        const trigger = { name, class: 'SCR_BaseTriggerEntity', kind: 'trigger', center: [world.x, world.z], radius: world.radius };
        if (!world.points) return [trigger];
        return [trigger, {
            name: `${name}_outline`, class: 'PolylineShapeEntity', kind: 'shape', curve: false, closed: world.closed,
            points: world.points.map(point => [point.x, point.z])
        }];
    });
    return {
        format: 'armoze-world-zones', version: 1, world: '$ArmaReforger:worlds/MP/MpTest/MpTest.ent', selection: false,
        terrain: [[0, 0], [256, 256]], entities: [...entities, ...extra]
    };
}
const plan = (file, zones = ZONES, map = MAP) => Reader.plan(Reader.parse(JSON.stringify(file)), zones, coordinates(), map);

test('an import that was not edited in Workbench changes nothing', () => {
    const result = plan(worldFile());
    assert.deepEqual(plain(result), { updates: [], additions: [], unchanged: 4, otherMap: 0, notInWorld: 0 });
});

test('edits made in Workbench come back, and each shape stays what it was', () => {
    const file = worldFile();
    const entity = end => file.entities.find(item => item.name.endsWith(end));
    entity(Generator.hashKey('c')).center = [130, 140];
    entity(Generator.hashKey('c')).radius = 30;
    entity(`${Generator.hashKey('r')}_outline`).points = [[70, 60], [110, 60], [110, 90], [70, 90]];
    entity(`${Generator.hashKey('l')}_outline`).points.push([100, 140]);
    entity(`${Generator.hashKey('p')}_outline`).points[2] = [125, 110];

    const updated = Object.fromEntries(plain(plan(file).updates).map(zone => [zone.id, zone]));
    assert.deepEqual([updated.c.cx, updated.c.cy, updated.c.radius], [260, 232, 60]);
    assert.deepEqual([updated.r.shape, updated.r.x, updated.r.y, updated.r.width, updated.r.height], ['rectangle', 140, 332, 80, 60]);
    assert.equal(updated.l.shape, 'polyline');
    assert.equal(updated.l.x1, undefined);
    assert.equal(updated.l.points.length, 3);
    assert.deepEqual(updated.p.points[2], { x: 250, y: 292 });
});

test('a rectangle pulled out of square becomes a polygon with no rectangle fields left', () => {
    const file = worldFile([ZONES[1]]);
    file.entities[1].points[0] = [50, 50];
    const [zone] = plan(file, [ZONES[1]]).updates;
    assert.equal(zone.shape, 'polygon');
    assert.equal(zone.width, undefined);
});

test('a square outline read for the first time is a rectangle', () => {
    assert.equal(plan(worldFile([ZONES[1]]), []).additions[0].shape, 'rectangle');
});

test('moving only the sphere around a drawn shape does not turn it into a circle', () => {
    const file = worldFile([ZONES[1]]);
    file.entities.splice(1, 1);
    file.entities[0].center = [5, 5];
    assert.equal(plan(file, [ZONES[1]]).unchanged, 1);
});

test('a rename in Workbench renames the zone and its label', () => {
    const file = worldFile([ZONES[0]]);
    file.entities[0].name = file.entities[0].name.replace('Red_Base', 'Red_HQ');
    const [zone] = plan(file, [ZONES[0]]).updates;
    assert.deepEqual([zone.name, zone.labelText, zone.cx], ['Red HQ', 'Red HQ', 240]);
});

test('a zone deleted here comes back with the key of its entity', () => {
    const [added] = plan(worldFile([ZONES[0]]), []).additions;
    assert.equal(added.workbenchKey, Generator.hashKey('c'));
    // The next read and the next import both find the same entity again.
    const zone = { id: 'different', ...added };
    assert.equal(plan(worldFile([ZONES[0]]), [zone]).unchanged, 1);
    assert.equal(Generator.zoneKey(zone), Generator.hashKey('c'));
});

test('zones of another map are left out and zones missing from the world are kept', () => {
    assert.deepEqual(plain(plan(worldFile(), ZONES, 'other.png')), { updates: [], additions: [], unchanged: 0, otherMap: 4, notInWorld: 4 });
});

const OWN = [
    { name: 'My Trigger', class: 'SCR_BaseTriggerEntity', kind: 'trigger', center: [80, 80], radius: 12.5 },
    { name: '', class: 'SCR_BaseTriggerEntity', kind: 'trigger', center: [90, 90], radius: 1 },
    { name: 'Fence', class: 'PolylineShapeEntity', kind: 'shape', curve: false, closed: false, points: [[1, 1], [2, 2], [3, 1]] },
    { name: 'River', class: 'SplineShapeEntity', kind: 'shape', curve: true, closed: false, points: [[1, 1], [2, 2], [3, 1]] }
];

test("the modder's own entities are linked, or kept as reference copies", () => {
    const additions = plan(worldFile([], OWN), []).additions;
    assert.deepEqual(plain(additions.map(zone => [zone.shape, zone.name, zone.workbenchLink.kind])), [
        ['circle', 'My Trigger', 'trigger'], ['circle', 'Workbench zone', 'reference'],
        ['polyline', 'Fence', 'shape'], ['polyline', 'River', 'reference']
    ]);
    const zones = additions.map((zone, index) => ({ id: `n${index}`, ...zone }));
    assert.equal(plan(worldFile([], OWN), zones).unchanged, 4);

    const script = Generator.generate(zones.map(zone => coordinates().transformZone(zone)), { mapName: MAP });
    assert.match(script, /UpdateLinkedTrigger\("My Trigger", 80\.00, 80\.00, 12\.50\);/);
    assert.match(script, /UpdateLinkedShape\("Fence", points\);/);
    assert.doesNotMatch(script, /River/);
    assert.doesNotMatch(script, /^\t\tImportZone\("/m);
});

test('a broken or foreign file is refused, and bad entities are dropped', () => {
    assert.throws(() => Reader.parse('{"format": "armoze'), /Run ARMOZE: Read Zones in Workbench again/);
    assert.throws(() => Reader.parse('{"zones": []}'), /not a file from/);
    const file = worldFile([], [
        { name: 'x', kind: 'trigger', center: [1, null], radius: 5 }, { name: 'y', kind: 'shape', points: [[1, 1]] }, null
    ]);
    assert.equal(Reader.parse(JSON.stringify(file)).entities.length, 0);
});

test('the terrain size calibrates a map with the same proportions only', () => {
    assert.deepEqual(plain(Reader.terrainCalibration([[100, 200], [356, 456]], 512, 512)), { scale: 0.5, originX: 100, originZ: 200 });
    assert.equal(Reader.terrainCalibration([[0, 0], [256, 256]], 1024, 512), null);
    assert.equal(Reader.terrainCalibration([[0, 0], [0, 0]], 512, 512), null);
});

test('project files keep valid Workbench links and routes, and drop bad ones', () => {
    const base = { shape: 'polyline', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] };
    const [good, bad] = context.ProjectSanitizer.zones([
        { ...base, workbenchKey: '0123abcd', workbenchLink: { name: 'A\nB', kind: 'shape' } },
        { ...base, workbenchKey: '"); Evil("', workbenchLink: { name: 'x', kind: 'nope' } }
    ]);
    assert.deepEqual([good.shape, good.workbenchKey, good.workbenchLink.name], ['polyline', '0123abcd', 'A B']);
    assert.deepEqual([bad.workbenchKey, bad.workbenchLink], [undefined, undefined]);
    assert.equal(context.ProjectSanitizer.zones([{ shape: 'polyline', points: [{ x: 1, y: 1 }] }]).length, 0);
});

test('a route is hit near its line, not in the area it bends around', () => {
    const route = { shape: 'polyline', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] };
    assert.equal(ZoneGeometry.contains(route, { x: 60, y: 4 }, 0.5), true);
    assert.equal(ZoneGeometry.contains(route, { x: 80, y: 40 }, 0.5), false);
});

test('the reader plugin only reads, and uses documented calls', () => {
    const source = WorkbenchReaderTemplate.source;
    const documented = new Set([
        'IsPrefabEditMode', 'IsGameMode', 'GetSelectedEntitiesCount', 'GetSelectedEntity', 'GetEditorEntityCount',
        'GetEditorEntity', 'GetWorldPath', 'SourceToEntity'
    ]);
    for (const [, call] of source.matchAll(/\bapi\.(\w+)\s*\(/g)) assert.ok(documented.has(call), call);
    assert.ok(source.includes('protected ref FileHandle m_File;'), 'without ref the file closes after one line');
    assert.equal(path.basename(WORLD_ZONES_FILE), WorkbenchReaderTemplate.FILE_NAME);
});

test('the main process reads only the fixed file, and the plugin can be sent alone', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'armoze-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    assert.deepEqual(await readWorldZones(dir), { text: null });
    const file = path.join(dir, WORLD_ZONES_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{}');
    assert.equal((await readWorldZones(dir)).text, '{}');

    if (process.platform !== 'win32') return;
    fs.writeFileSync(path.join(dir, 'addon.gproj'), 'x');
    assert.deepEqual((await sendScripts(dir, { reader: WorkbenchReaderTemplate.source })).files, [MOD_FILES.reader]);
    await assert.rejects(sendScripts(dir, { other: 'x' }), /nothing to send/);
});

test('the summary says what changes and what is left alone', () => {
    const text = WorldZonesUI.describePlan({ updates: [1], additions: [1, 2], unchanged: 3, otherMap: 0, notInWorld: 1 });
    assert.equal(text, '1 zone changed, 2 zones are new here, 3 zones are the same. 1 zone on this map is not in that world and stays as it is.');
});
