/**
 * Workbench Plugin Generator
 *
 * Emits an Enfusion Workbench plugin (.c) that recreates the drawn zones as
 * real trigger entities in the World Editor, so gameplay events can fire on
 * the same areas that were authored on the map.
 *
 * Invariants:
 * - The emitted file must compile as Enforce script on its own. Every function
 *   it calls is either defined in the file or is a documented Workbench API
 *   member (verified against BohemiaInteractive/Arma-Reforger-Script-Diff:
 *   WorldEditorAPI.c, SCR_ImportShapefilePlugin.c).
 * - Zone coordinates arrive already transformed into Enfusion world metres by
 *   CoordinateSystemService: `x`/`cx` are world X, `y`/`cy` and point `.y` are
 *   world Z. Elevation is resolved at import time from the terrain.
 * - The file works on re-import: see WorkbenchPluginTemplate for how it finds,
 *   updates and removes only its own entities.
 * - Enfusion triggers are spheres (BaseGameTriggerEntity.SetSphereRadius), so
 *   only circles map exactly. Every other shape gets an enclosing-sphere
 *   trigger PLUS a PolylineShapeEntity tracing the true outline, and the
 *   approximation is stated in the generated file rather than hidden.
 * - A marker becomes the prefab the user chose. Without one it is planning only
 *   and is left out. A route becomes its line, without a trigger, plus one
 *   waypoint per point when it has a waypoint prefab.
 */
class WorkbenchPluginGenerator {
    static get TRIGGER_CLASS() { return 'SCR_BaseTriggerEntity'; }
    static get OUTLINE_CLASS() { return 'PolylineShapeEntity'; }
    static get POINTS_PER_METHOD() { return 200; }

    /**
     * @param {Array} zones  World-space zones (already coordinate-transformed).
     * @param {Object} options
     * @param {string} [options.triggerClass]  Entity class to spawn per zone.
     * @returns {string} Enforce source for an ARMOZE import plugin.
     */
    static generate(zones = [], options = {}) {
        // Reference copies already exist in the world and cannot be found again.
        const shapes = zones.filter(zone => zone?.workbenchLink?.kind !== 'reference')
            .map(zone => this.describeZone(zone)).filter(Boolean);
        const approximated = shapes.filter(shape => shape.approximate).length;

        return `// =============================================================
// ARMOZE zone import plugin
// Generated ${new Date().toISOString()}
// Zones, markers and routes: ${shapes.length}${approximated ? ` (${approximated} approximated as spheres, outlines included)` : ''}
//
// Place this file in your mod under Scripts/WorkbenchGame/ and
// run it from the World Editor: Plugins > ARMOZE: Import Zones.
// Each zone becomes a trigger entity on the current entity layer, and
// each marker the prefab you chose for it.
// Run it again after a new export: its own entities are updated, zones
// you deleted are removed, and everything else is left alone. Keep the
// _ARMOZE_ part of the entity names, because that is how it finds them.
// =============================================================

#ifdef WORKBENCH
[WorkbenchPluginAttribute(
	name: "ARMOZE: Import Zones",
	description: "Create or update trigger entities for map-authored zones.",
	shortcut: "Ctrl+Shift+I",
	wbModules: { "WorldEditor" },
	awesomeFontCode: 0xF5EE)]
class ARMOZE_ImportZonesPlugin : WorkbenchPlugin
{
	protected static const string TRIGGER_CLASS = "${this.escape(options.triggerClass || this.TRIGGER_CLASS)}";
	protected static const string OUTLINE_CLASS = "${this.OUTLINE_CLASS}";
	protected static const string OUTLINE_SUFFIX = "_outline";
	protected static const string POINT_SUFFIX = "_point";
	protected static const string WAYPOINT_SUFFIX = "_wp";
	protected static const string NAME_MARK = "_ARMOZE_";
	protected static const string MAP_KEY = "${this.hashKey(options.mapName || '')}";

	protected WorldEditorAPI m_Api;
	protected ref map<string, string> m_mExisting = new map<string, string>();
	protected ref array<string> m_aOtherSceneKeys = {};
	protected ref array<string> m_aImportedKeys = {};
	protected int m_iCreated;
	protected int m_iUpdated;
	protected int m_iRemoved;
	protected int m_iSkipped;

	override void Run()
	{
		WorldEditor worldEditor = Workbench.GetModule(WorldEditor);
		if (!worldEditor || !worldEditor.GetApi())
		{
			Print("ARMOZE: open a world in the World Editor first.", LogLevel.ERROR);
			return;
		}

		m_Api = worldEditor.GetApi();
		if (m_Api.UndoOrRedoIsRestoring())
			return;
		if (m_Api.IsPrefabEditMode() || m_Api.IsGameMode())
		{
			Print("ARMOZE: leave prefab edit or game mode before importing zones.", LogLevel.ERROR);
			return;
		}

		m_mExisting.Clear();
		m_aOtherSceneKeys.Clear();
		m_aImportedKeys.Clear();
		m_iCreated = 0;
		m_iUpdated = 0;
		m_iRemoved = 0;
		m_iSkipped = 0;
		FindExisting();

		m_Api.BeginEntityAction("ARMOZE zone import");
		ImportZones();
		RemoveStale();
		m_Api.EndEntityAction("ARMOZE zone import");

		Print(string.Format("ARMOZE: %1 created, %2 updated, %3 removed, %4 skipped.", m_iCreated, m_iUpdated, m_iRemoved, m_iSkipped), LogLevel.NORMAL);
	}

	protected void ImportZones()
	{
${shapes.length ? shapes.map((shape, index) => `\t\tImportZone${index}();`).join('\n') : '\t\t// No zones were present at export time.'}
	}
${shapes.map((shape, index) => this.emitZone(shape, index)).join('')}
${WorkbenchPluginTemplate.methods}
}
#endif // WORKBENCH
`;
    }

    /**
     * Normalize a zone into { name, key, x, z, radius, points[], approximate }.
     * Returns null when the zone carries no usable geometry, so a silent
     * placeholder at the world origin can never be emitted.
     */
    static describeZone(zone) {
        if (!zone) return null;
        const name = this.entityName(zone);
        const key = this.zoneKey(zone);
        const link = zone.workbenchLink;
        const comment = typeof zone.name === 'string' && zone.name.trim() ? zone.name.trim() : name;

        if (zone.shape === 'marker') {
            if (!zone.prefab || !this.isFinitePair(zone.cx, zone.cy)) return null;
            return { name, key, comment, marker: true, x: zone.cx, z: zone.cy, prefab: zone.prefab, approximate: false };
        }

        if (this.isFinitePair(zone.cx, zone.cy) && Number.isFinite(zone.radius)) {
            return { name, key, comment, x: zone.cx, z: zone.cy, radius: Math.abs(zone.radius), points: null, approximate: false, link };
        }

        const points = this.outlinePoints(zone);
        if (!points || points.length < 2) return null;

        if (zone.routeType && !link) {
            const waypoint = zone.routeType === 'patrol' ? zone.prefab || '' : '';
            return { name, key, comment, route: true, points, closed: false, prefab: waypoint, approximate: false };
        }

        const xs = points.map(p => p.x);
        const zs = points.map(p => p.z);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minZ = Math.min(...zs), maxZ = Math.max(...zs);
        const x = (minX + maxX) / 2;
        const z = (minZ + maxZ) / 2;
        const radius = Math.max(
            Math.hypot(maxX - minX, maxZ - minZ) / 2,
            0.5
        );

        const closed = !['line', 'polyline'].includes(zone.shape) && points.length > 2;
        return { name, key, comment, x, z, radius, points, closed, approximate: true, link };
    }

    /** World-space outline for any non-circular shape, or null. */
    static outlinePoints(zone) {
        if (Array.isArray(zone.points) && zone.points.length >= 2) {
            const mapped = zone.points
                .filter(p => this.isFinitePair(p?.x, p?.y))
                .map(p => ({ x: p.x, z: p.y }));
            return mapped.length >= 2 ? mapped : null;
        }

        if (this.isFinitePair(zone.x1, zone.y1) && this.isFinitePair(zone.x2, zone.y2)) {
            return [{ x: zone.x1, z: zone.y1 }, { x: zone.x2, z: zone.y2 }];
        }

        if (this.isFinitePair(zone.x, zone.y) && Number.isFinite(zone.width) && Number.isFinite(zone.height)) {
            const x2 = zone.x + zone.width;
            const z2 = zone.y + zone.height;
            return [
                { x: zone.x, z: zone.y },
                { x: x2, z: zone.y },
                { x: x2, z: z2 },
                { x: zone.x, z: z2 }
            ];
        }

        return null;
    }

    /** One method per zone: Enforce limits the number of instructions in a function. */
    static emitZone(shape, index) {
        const method = `ImportZone${index}`;
        if (shape.marker || shape.route) return this.emitPlaced(shape, method);
        const args = `"${this.escape(shape.name)}", "${shape.key}", ${this.num(shape.x)}, ${this.num(shape.z)}, ${this.num(shape.radius)}`;
        const points = shape.points ? this.emitPoints(method, 'points', shape.points, '\t') : { body: '', methods: '' };
        if (shape.link) return this.emitLinkedZone(shape, method, points);
        const outline = shape.points ? `, points, ${shape.closed}` : '';
        return `
	//! ${this.commentSafe(shape.comment)}${shape.approximate ? ' (sphere around the drawn outline)' : ''}
	protected void ${method}()
	{
${shape.points ? '\t\tarray<vector> points = {};\n' : ''}${points.body}		ImportZone(${args}${outline});
	}
${points.methods}`;
    }

    /** Markers and routes: a prefab at a point, or a line with optional waypoints. */
    static emitPlaced(shape, method) {
        const id = `"${this.escape(shape.name)}", "${shape.key}"`;
        const prefab = `"${this.escape(shape.prefab)}"`;
        const points = shape.route ? this.emitPoints(method, 'points', shape.points, '\t') : { body: '', methods: '' };
        const call = shape.route
            ? `ImportRoute(${id}, points, ${prefab});`
            : `ImportMarker(${id}, ${this.num(shape.x)}, ${this.num(shape.z)}, ${prefab});`;
        return `
	//! ${this.commentSafe(shape.comment)}
	protected void ${method}()
	{
${shape.route ? '\t\tarray<vector> points = {};\n' : ''}${points.body}		${call}
	}
${points.methods}`;
    }

    /** A zone read from an entity ARMOZE did not make: change that entity, never add one. */
    static emitLinkedZone(shape, method, points) {
        const name = `"${this.escape(shape.link.name)}"`;
        const call = shape.points
            ? `UpdateLinkedShape(${name}, points);`
            : `UpdateLinkedTrigger(${name}, ${this.num(shape.x)}, ${this.num(shape.z)}, ${this.num(shape.radius)});`;
        return `
	//! ${this.commentSafe(shape.comment)} (from your own entity)
	protected void ${method}()
	{
${shape.points ? '\t\tarray<vector> points = {};\n' : ''}${points.body}		${call}
	}
${points.methods}`;
    }

    /**
     * Enforce lines that fill an array<vector>. A freehand shape can have more
     * points than one function may hold, so later points go in extra methods.
     * @returns {{body: string, methods: string}}
     */
    static emitPoints(prefix, target, points, indent) {
        const insert = (name, list) => list
            .map(p => `${indent}${indent}${name}.Insert(Vector(${this.num(p.x)}, 0, ${this.num(p.z)}));\n`).join('');
        let body = insert(target, points.slice(0, this.POINTS_PER_METHOD));
        let methods = '';
        for (let start = this.POINTS_PER_METHOD, part = 1; start < points.length; start += this.POINTS_PER_METHOD, part++) {
            const name = `${prefix}Points${part}`;
            body += `${indent}${indent}${name}(${target});\n`;
            methods += `\n${indent}protected void ${name}(notnull array<vector> points)\n${indent}{\n` +
                `${insert('points', points.slice(start, start + this.POINTS_PER_METHOD))}${indent}}\n`;
        }
        return { body, methods };
    }

    /** The key in the entity name. A zone read back from a world keeps the key it had there. */
    static zoneKey(zone) {
        return zone.workbenchKey || this.hashKey(zone.id || `name:${zone.name}`);
    }

    /** Stable 8 character key (FNV-1a) that is safe inside an entity name. */
    static hashKey(value) {
        let hash = 0x811c9dc5;
        for (const char of new TextEncoder().encode(String(value))) {
            hash = Math.imul(hash ^ char, 0x01000193) >>> 0;
        }
        return hash.toString(16).padStart(8, '0');
    }

    /** Enforce entity names: letters, digits and underscores only. */
    static entityName(zone) {
        const base = (typeof zone.name === 'string' ? zone.name : '').trim() || 'Zone';
        const cleaned = base.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
        const safe = cleaned || 'Zone';
        return /^[0-9]/.test(safe) ? `Zone_${safe}` : safe;
    }

    static isFinitePair(a, b) {
        return Number.isFinite(a) && Number.isFinite(b);
    }

    static num(value) {
        return Number(value).toFixed(2);
    }

    static escape(value) {
        return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    }

    static commentSafe(value) {
        return String(value).replace(/[\r\n]+/g, ' ');
    }
}

if (typeof window !== 'undefined') {
    window.WorkbenchPluginGenerator = WorkbenchPluginGenerator;
}
