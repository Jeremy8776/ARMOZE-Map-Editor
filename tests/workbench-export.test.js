/**
 * Workbench plugin + EnfusionScript export tests.
 *
 * These assert the STRUCTURE of the generated Enforce source, not just the
 * coordinate maths. The previous generator produced output that could never
 * compile (it called a CreateZone function it never defined, and emitted enum
 * members that were not declared), and the coordinate-only tests passed
 * throughout. Anything asserted here is checkable without Workbench.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** Braces in code, not in the text of a string. */
const count = (script, brace) => script.replace(/"[^"\n]*"/g, '').split(brace).length;

function loadScriptExport(relativePath, exportName, extraContext = {}) {
    const absolutePath = path.join(__dirname, '..', relativePath);
    const source = fs.readFileSync(absolutePath, 'utf8');
    const context = { module: { exports: {} }, exports: {}, require, console, window: {}, ...extraContext };
    vm.runInNewContext(`${source}\nmodule.exports = ${exportName};`, context, { filename: absolutePath });
    return context.module.exports;
}

const WorkbenchPluginTemplate = loadScriptExport('js/services/workbench-plugin-template.js', 'WorkbenchPluginTemplate');
const ZoneRuntimeTemplate = loadScriptExport('js/services/zone-runtime-template.js', 'ZoneRuntimeTemplate');
const WorkbenchPluginGenerator = loadScriptExport(
    'js/services/workbench-plugin-generator.js',
    'WorkbenchPluginGenerator',
    { WorkbenchPluginTemplate, TextEncoder }
);
const ScriptGenerator = loadScriptExport('js/services/script-generator.js', 'ScriptGenerator', {
    WorkbenchPluginGenerator, ZoneRuntimeTemplate
});
const Utils = loadScriptExport('js/utils.js', 'Utils');
const ExportHandler = loadScriptExport('js/export-handler.js', 'ExportHandler', {
    ScriptGenerator,
    UTIF: {},
    Utils
});

// The app's shipped default profiles (js/ui/zone-profile-manager.js).
const DEFAULT_PROFILE_IDS = ['blufor', 'opfor', 'safe', 'restricted'];

const CIRCLE = { name: 'Red Base', profileId: 'opfor', shape: 'circle', cx: 1200, cy: 3400, radius: 250, color: '#ff0000', opacity: 0.4 };
const RECT = { name: 'Blue Base', profileId: 'blufor', shape: 'rectangle', x: 100, y: 200, width: 400, height: 300, color: '#0066ff', opacity: 0.4 };
const LINE = { name: 'MSR Wolf', profileId: 'safe', shape: 'line', x1: 0, y1: 0, x2: 800, y2: 600, color: '#00ff88', opacity: 1 };
const POLY = { name: 'Patrol Sector', profileId: 'restricted', shape: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], color: '#ff4757', opacity: 0.2 };

/** Arguments of each ImportZone(...) call: name, key, x, z, radius, then the outline flags. */
function importCalls(script) {
    return [...script.matchAll(/^\t\tImportZone\("([^"]*)", "([^"]*)", ([-\d.]+), ([-\d.]+), ([-\d.]+)(, points, (true|false))?\);$/gm)]
        .map(([, name, key, x, z, radius, outline, closed]) => ({
            name, key, x: Number(x), z: Number(z), radius: Number(radius), outline: !!outline, closed: closed === 'true'
        }));
}

function insertedPoints(script) {
    return [...script.matchAll(/^\s+[\w.]+\.Insert\(Vector\(([-\d.]+), 0, ([-\d.]+)\)\);$/gm)].map(m => [Number(m[1]), Number(m[2])]);
}

test('Workbench plugin defines every function it calls', () => {
    const script = WorkbenchPluginGenerator.generate([CIRCLE, RECT, LINE, POLY]);
    const defined = new Set([...script.matchAll(/^\t(?:protected |override )+[\w<>]+ (\w+)\(/gm)].map(m => m[1]));
    const known = new Set(['Print', 'Vector', 'if', 'for', 'foreach', 'WorkbenchPluginAttribute', 'ContainerIdPathEntry']);
    const code = script.replace(/\/\/.*$/gm, '').replace(/"[^"]*"/g, '""');
    for (const [, name] of code.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) {
        assert.ok(defined.has(name) || known.has(name), `generated plugin calls ${name}() but never defines it`);
    }
    assert.ok(defined.has('ImportZone') && defined.has('RemoveStale'));
});

test('Workbench plugin only calls documented WorldEditorAPI members', () => {
    // Checked against Workbench\docs of Arma Reforger Tools 1.9 and by running it.
    const documented = new Set([
        'BeginEntityAction', 'EndEntityAction', 'UndoOrRedoIsRestoring', 'IsPrefabEditMode', 'IsGameMode',
        'GetCurrentEntityLayerId', 'GetCurrentSubScene', 'GetEditorEntityCount', 'GetEditorEntity', 'FindEntityByName',
        'CreateEntity', 'DeleteEntity', 'RenameEntity', 'SourceToEntity', 'SetVariableValue', 'BeginEditSequence',
        'EndEditSequence', 'CreateObjectArrayVariableMember', 'RemoveObjectArrayVariableMember', 'TryGetTerrainSurfaceY'
    ]);
    const script = WorkbenchPluginGenerator.generate([CIRCLE, POLY]);
    const apiCalls = new Set([...script.matchAll(/\bm_Api\.(\w+)\s*\(/g)].map(m => m[1]));
    assert.ok(apiCalls.size > 0, 'expected the plugin to use the WorldEditorAPI');
    for (const call of apiCalls) assert.ok(documented.has(call), `${call}() is not a documented WorldEditorAPI member`);
    assert.match(script, /Workbench\.GetModule\(WorldEditor\)/);
});

test('Workbench plugin places a circle zone at its exact world X/Z and radius', () => {
    const [call] = importCalls(WorkbenchPluginGenerator.generate([CIRCLE]));
    assert.deepEqual([call.name, call.x, call.z, call.radius, call.outline], ['Red_Base', 1200, 3400, 250, false]);
});

test('Workbench plugin keeps the midpoint and true outline of a line', () => {
    // Regression: lines once fell through to a radius-1 zone at the world origin.
    const script = WorkbenchPluginGenerator.generate([LINE]);
    const [call] = importCalls(script);
    assert.deepEqual([call.x, call.z, call.radius, call.closed], [400, 300, 500, false]);
    assert.deepEqual(insertedPoints(script), [[0, 0], [800, 600]]);
});

test('Workbench plugin closes rectangle and polygon outlines through every corner', () => {
    const rect = WorkbenchPluginGenerator.generate([RECT]);
    assert.equal(importCalls(rect)[0].closed, true);
    assert.deepEqual(insertedPoints(rect), [[100, 200], [500, 200], [500, 500], [100, 500]]);
    const poly = WorkbenchPluginGenerator.generate([POLY]);
    assert.equal(importCalls(poly)[0].closed, true);
    assert.equal(insertedPoints(poly).length, 3);
});

test('Workbench plugin sanitises zone names into valid Enforce identifiers', () => {
    const names = importCalls(WorkbenchPluginGenerator.generate([
        { ...CIRCLE, name: 'Base "Alpha" / 1' }, { ...CIRCLE, name: '2nd Line' }, { ...CIRCLE, name: '   ' }
    ])).map(call => call.name);
    assert.deepEqual(names, ['Base_Alpha_1', 'Zone_2nd_Line', 'Zone']);
});

test('Workbench plugin skips zones with no usable geometry instead of inventing them', () => {
    const calls = importCalls(WorkbenchPluginGenerator.generate([
        { name: 'Broken', shape: 'circle', cx: undefined, cy: undefined, radius: undefined },
        { name: 'Empty Poly', shape: 'polygon', points: [] },
        CIRCLE
    ]));
    assert.deepEqual(calls.map(call => call.name), ['Red_Base']);
});

test('re-import keys follow the zone, not its name, and the map, not the export', () => {
    const generate = (zone, mapName) => WorkbenchPluginGenerator.generate([zone], { mapName });
    const key = (zone, mapName) => importCalls(generate(zone, mapName))[0].key;
    const zone = { ...CIRCLE, id: 'zone_1' };
    assert.match(key(zone), /^[0-9a-f]{8}$/);
    assert.equal(key(zone, 'a.png'), key({ ...zone, name: 'Renamed', cx: 5 }, 'a.png'));
    assert.notEqual(key(zone), key({ ...zone, id: 'zone_2' }));
    const mapKey = script => /MAP_KEY = "([0-9a-f]{8})"/.exec(script)[1];
    assert.equal(mapKey(generate(zone, 'a.png')), mapKey(generate({ ...zone, id: 'zone_2' }, 'a.png')));
    assert.notEqual(mapKey(generate(zone, 'a.png')), mapKey(generate(zone, 'b.png')));
});

test('shapes with many points are split so no function is too large to compile', () => {
    const points = Array.from({ length: 950 }, (_, i) => ({ x: i, y: i * i }));
    const zone = { ...POLY, points };
    for (const script of [WorkbenchPluginGenerator.generate([zone]), enfusionScript([zone])]) {
        assert.deepEqual(insertedPoints(script), points.map(p => [p.x, p.y]));
        const perMethod = script.split(/protected void /).map(part => (part.match(/\.Insert\(Vector\(/g) || []).length);
        assert.ok(Math.max(...perMethod) <= 200);
    }
});

test('Workbench plugin is guarded for Workbench-only compilation and is empty-safe', () => {
    const script = WorkbenchPluginGenerator.generate([]);
    assert.match(script, /^\/\/ =+\n\/\/ ARMOZE zone import plugin/);
    assert.match(script, /#ifdef WORKBENCH/);
    assert.match(script, /#endif \/\/ WORKBENCH/);
    assert.match(script, /class ARMOZE_ImportZonesPlugin : WorkbenchPlugin/);
    assert.match(script, /wbModules: \{ "WorldEditor" \}/);
    // Braces must balance or the file cannot compile.
    assert.equal(count(script, '{'), count(script, '}'));
});

test('Workbench import and clean-up share one undo action', () => {
    const run = /override void Run\(\)([\s\S]*?)\n\t\}\n/.exec(WorkbenchPluginGenerator.generate([CIRCLE, RECT]))[1];
    const order = ['FindExisting();', 'BeginEntityAction', 'ImportZones();', 'RemoveStale();', 'EndEntityAction'].map(part => run.indexOf(part));
    assert.ok(order.every((at, index) => at > (order[index - 1] ?? -1)), order.join());
});

test('EnfusionScript export declares every zone type it uses', () => {
    // Regression: the enum was hardcoded to SAFE/RESTRICTED/PVP/SPAWN/
    // OBJECTIVE/CUSTOM, so the shipped blufor and opfor profiles (and every
    // user-created profile) emitted undeclared enum members.
    const handler = new ExportHandler(null, null, null);
    const zones = DEFAULT_PROFILE_IDS.map((profileId, index) => ({
        ...CIRCLE, name: `Zone ${index}`, profileId
    }));
    const script = ScriptGenerator.generateEnfusionManager(
        zones, handler.getEnfusionType, handler.hexToInt, handler.escapeString
    );
    assert.doesNotMatch(script, /EZoneType/, 'zone types must not depend on a fixed enum');
    for (const profileId of DEFAULT_PROFILE_IDS) {
        assert.ok(script.includes(`"${profileId}"`), `profile ${profileId} must survive export`);
    }
});

test('EnfusionScript export tolerates a zone with no opacity and initialises itself', () => {
    const handler = new ExportHandler(null, null, null);
    const script = ScriptGenerator.generateEnfusionManager(
        [{ ...CIRCLE, opacity: undefined }], handler.getEnfusionType, handler.hexToInt, handler.escapeString
    );
    assert.match(script, /zone\.m_fOpacity = 1\.00;/);
    assert.match(script, /override void OnPostInit\(IEntity owner\)/, 'InitZones must actually be called');
    assert.match(script, /InitZones\(\);/);
    assert.equal(count(script, '{'), count(script, '}'));
});

test('EnfusionScript export declares the component class Workbench needs', () => {
    const header = ScriptGenerator.getEnfusionHeader();
    assert.match(header, /\[ComponentEditorProps\([^\n]+\)\]\s*class SCR_ZoneManagerComponentClass: SCR_BaseGameModeComponentClass/);
    assert.equal(header.match(/ComponentEditorProps/g).length, 1);
    assert.match(header, /array<ref ZoneDefinition> GetZones\(\)/);
});

// The next three were found by compiling real exports in Workbench 1.9.0.42.
// Enforce rules that differ from C-like expectations are easy to break again.

function enfusionScript(zones) {
    const handler = new ExportHandler(null, null, null);
    return ScriptGenerator.generateEnfusionManager(
        zones, handler.getEnfusionType, handler.hexToInt, handler.escapeString
    );
}

test('EnfusionScript export names no member after an engine type', () => {
    const script = enfusionScript([CIRCLE, RECT, LINE, POLY]);
    const body = script.match(/class ZoneDefinition \{([\s\S]*?)void ZoneDefinition/)[1];
    const members = [...body.matchAll(/(\w+);/g)].map(match => match[1]);
    assert.equal(members.length, 12);
    for (const member of members) {
        assert.match(member, /^m_/, `${member} can clash with an engine type such as Shape or Color`);
    }
    for (const [, used] of script.matchAll(/\bzone\.(m_\w+)/g)) {
        assert.ok(members.includes(used), `zone.${used} is not declared`);
    }
});

test('EnfusionScript export declares no local twice in one function', () => {
    // Enforce ignores { } when scoping locals, so a repeat fails with
    // "Multiple declaration of variable".
    for (const script of [enfusionScript([CIRCLE, RECT, LINE, POLY]), WorkbenchPluginGenerator.generate([CIRCLE, RECT, LINE, POLY])]) {
        const bodies = script.split(/^(?:\t| {4})(?=\w[^=;\n]*\([^;\n]*\)\s*\{?$)/m);
        assert.ok(bodies.length > 10);
        for (const body of bodies) {
            const locals = [...body.matchAll(/(?:^\s+|for(?:each)? \(|, )(?:int|float|bool|string|vector|array<[^>]+>|IEntity|IEntitySource|BaseContainer|ZoneDefinition) (\w+)(?= =|;| :|,)/gm)].map(m => m[1]);
            assert.equal(new Set(locals).size, locals.length, `${locals} in ${body.slice(0, 80)}`);
        }
    }
});

test('EnfusionScript export survives backslashes, quotes and line breaks in names', () => {
    const script = enfusionScript([
        { ...CIRCLE, name: 'Back\\slash\\' },
        { ...CIRCLE, name: 'Say "Hi"' },
        { ...CIRCLE, name: 'Two\r\nLines' }
    ]);
    assert.ok(script.includes('ZoneDefinition("Back\\\\slash\\\\", '));
    assert.ok(script.includes('ZoneDefinition("Say \\"Hi\\"", '));
    assert.ok(script.includes('ZoneDefinition("Two Lines", '));
    assert.match(script, /^ +\/\/! Two Lines$/m, 'a line break must not escape the comment');
});
