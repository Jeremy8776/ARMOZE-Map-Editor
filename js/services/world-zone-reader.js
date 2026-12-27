/**
 * World Zone Reader
 *
 * Works out what a file written by the "ARMOZE: Read Zones" Workbench plugin
 * changes on the map. Pure: WorldZonesUI asks the user and applies the plan.
 *
 * How an entity finds its zone:
 * - Entities ARMOZE made carry the map key and zone key in their name. A zone
 *   that was deleted here and is read back keeps that key (workbenchKey), so
 *   the next import updates the same entity.
 * - Other named entities become linked zones (workbenchLink). Importing moves
 *   and resizes the original entity instead of making a second one.
 * - Entities without a name, and curves, cannot be written back safely. They
 *   come in as reference copies.
 */
class WorldZoneReader {
    static get OWN_NAME() { return /^(.+)_ARMOZE_([0-9a-f]{8})_([0-9a-f]{8})(_outline|_point)?$/; }
    /** Metres. Workbench stores 32-bit floats and exports have two decimals. */
    static get TOLERANCE() { return 0.05; }
    static get MAX_ENTITIES() { return 5000; }

    /** @returns {Object} the checked file, or throws a message for the user */
    static parse(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch {
            throw new Error('The file from Workbench is incomplete. Run ARMOZE: Read Zones in Workbench again.');
        }
        if (data?.format !== WorkbenchReaderTemplate.FORMAT || data.version !== 1 || !Array.isArray(data.entities)) {
            throw new Error('That is not a file from the ARMOZE: Read Zones plugin, or it needs a newer ARMOZE.');
        }
        const pair = (value) => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
        const entities = data.entities.slice(0, this.MAX_ENTITIES).map(entity => {
            const name = ProjectSanitizer.text(entity?.name, '').trim();
            if (entity?.kind === 'trigger' && pair(entity.center) && entity.radius > 0) {
                return { name, kind: 'trigger', x: entity.center[0], z: entity.center[1], radius: entity.radius };
            }
            if (entity?.kind === 'point' && pair(entity.center)) {
                return { name, kind: 'point', x: entity.center[0], z: entity.center[1], prefab: MarkerCatalog.cleanPrefab(entity.prefab) };
            }
            if (entity?.kind === 'shape' && Array.isArray(entity.points) && entity.points.length > 1 && entity.points.every(pair)) {
                return {
                    name, kind: 'shape', curve: !!entity.curve, closed: !!entity.closed && entity.points.length > 2,
                    points: entity.points.map(([x, z]) => ({ x, z }))
                };
            }
            return null;
        }).filter(Boolean);
        const terrain = Array.isArray(data.terrain) && data.terrain.length === 2 && data.terrain.every(pair) ? data.terrain : null;
        return { world: ProjectSanitizer.text(data.world, '').replace(/^.*[:/]/, ''), selection: !!data.selection, terrain, entities };
    }

    /** Scale and origin when the map image covers the whole terrain, else null. */
    static terrainCalibration(terrain, mapWidth, mapHeight) {
        if (!terrain) return null;
        const [[minX, minZ], [maxX, maxZ]] = terrain;
        try {
            const { scale } = CalibrationService.getWorldSizeSettings(mapWidth, mapHeight, maxX - minX, maxZ - minZ);
            return { scale, originX: minX, originZ: minZ };
        } catch {
            return null;
        }
    }

    /**
     * @returns {{updates: Object[], additions: Object[], unchanged: number, otherMap: number, notInWorld: number}}
     *   updates are whole replacement zones, additions are fields for new ones
     */
    static plan(file, zones, coordinateSystem, mapName) {
        const mapKey = WorkbenchPluginGenerator.hashKey(mapName || '');
        const plan = { updates: [], additions: [], unchanged: 0, otherMap: 0, notInWorld: 0 };
        const seen = new Set();

        for (const found of this.group(file.entities)) {
            if (found.mapKey && found.mapKey !== mapKey) {
                plan.otherMap++;
                continue;
            }
            const zone = zones.find(item => !seen.has(item.id) && this.matches(item, found, coordinateSystem));
            if (!zone) {
                plan.additions.push(this.newZone(found, coordinateSystem));
                continue;
            }
            seen.add(zone.id);
            const updated = this.updatedZone(zone, found, coordinateSystem);
            if (updated) plan.updates.push(updated);
            else plan.unchanged++;
        }
        // A full read has no unmarked shapes in it, so their absence means nothing.
        // A marker without a prefab is never sent.
        const expected = zones.filter(zone => !['shape', 'reference'].includes(zone.workbenchLink?.kind) &&
            (zone.shape !== 'marker' || zone.prefab));
        if (!file.selection) plan.notInWorld = expected.filter(zone => !seen.has(zone.id)).length;
        return plan;
    }

    /** One item per zone: the outline and sphere ARMOZE made for it belong together. */
    static group(entities) {
        const own = new Map();
        const items = [];
        for (const entity of entities) {
            const match = this.OWN_NAME.exec(entity.name);
            if (!match) {
                items.push({ name: entity.name, entity });
                continue;
            }
            const [, name, mapKey, key, ending] = match;
            const id = `${mapKey}_${key}`;
            if (!own.has(id)) {
                own.set(id, { name, mapKey, key, entity: null, hasTrigger: false });
                items.push(own.get(id));
            }
            // The outline is the drawn shape. The sphere only encloses it.
            const item = own.get(id);
            if (ending || !item.entity) item.entity = entity;
            if (entity.kind === 'trigger') item.hasTrigger = true;
        }
        return items;
    }

    static matches(zone, found, coordinateSystem) {
        if (found.key) return WorkbenchPluginGenerator.zoneKey(zone) === found.key;
        if (found.name) return zone.workbenchLink?.name === found.name;
        return zone.workbenchLink?.kind === 'reference' && this.sameGeometry(zone, found.entity, coordinateSystem);
    }

    static updatedZone(zone, found, coordinateSystem) {
        const { entity } = found;
        // Only the sphere was read, so the drawn shape is not known.
        const hasShape = entity.kind === 'shape' || (entity.kind === 'point' ? 'marker' : 'circle') === zone.shape;
        const moved = hasShape && !this.sameGeometry(zone, entity, coordinateSystem);
        const renamed = !!found.key && found.name !== WorkbenchPluginGenerator.entityName(zone);
        if (!moved && !renamed) return null;

        const next = moved ? ZoneGeometry.replace(zone, this.geometry(entity, coordinateSystem, zone.shape)) : { ...zone };
        if (renamed) {
            next.name = this.readableName(found.name);
            if (zone.labelText === zone.name) next.labelText = next.name;
        }
        return next;
    }

    static newZone(found, coordinateSystem) {
        const { entity } = found;
        const name = this.readableName(found.name) || 'Workbench zone';
        const link = found.key
            ? { workbenchKey: found.key }
            : { workbenchLink: { name: found.name, kind: found.name && !entity.curve ? entity.kind : 'reference' } };
        if (entity.kind === 'point') {
            const { color, ...marker } = { ...MarkerCatalog.newMarker([]), ...MarkerCatalog.describePrefab(entity.prefab) };
            return {
                ...marker, ...this.geometry(entity, coordinateSystem), name, labelText: name, prefab: entity.prefab, ...link,
                color: MarkerCatalog.AFFILIATIONS[marker.affiliation].color
            };
        }
        // ARMOZE gives every zone a trigger, so its own line without one was a route.
        const isRoute = !!found.key && !found.hasTrigger && !entity.closed;
        return {
            ...this.geometry(entity, coordinateSystem, isRoute ? 'polyline' : null),
            name, labelText: name, ...link, ...(isRoute ? { routeType: 'plain' } : {})
        };
    }

    static readableName(name) {
        return name.replace(/_/g, ' ').trim();
    }

    /** Map-pixel geometry for an entity. A drawn polygon stays one, even when it is square. */
    static geometry(entity, coordinateSystem, previousShape = null) {
        if (entity.kind === 'point') {
            const position = coordinateSystem.worldToMap(entity);
            return { shape: 'marker', cx: position.x, cy: position.y };
        }
        if (entity.kind === 'trigger') {
            const center = coordinateSystem.worldToMap(entity);
            return { shape: 'circle', cx: center.x, cy: center.y, radius: coordinateSystem.worldLengthToMap(entity.radius) };
        }
        const points = entity.points.map(point => coordinateSystem.worldToMap(point));
        if (!entity.closed && points.length === 2 && previousShape !== 'polyline') {
            const [start, end] = points;
            return { shape: 'line', x1: start.x, y1: start.y, x2: end.x, y2: end.y, points };
        }
        if ([null, 'rectangle'].includes(previousShape) && entity.closed && this.isRectangle(entity.points)) {
            const xs = points.map(point => point.x);
            const ys = points.map(point => point.y);
            const x = Math.min(...xs);
            const y = Math.min(...ys);
            return { shape: 'rectangle', x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
        }
        return { shape: entity.closed ? 'polygon' : 'polyline', points };
    }

    static isRectangle(points) {
        const near = (a, b) => Math.abs(a - b) <= this.TOLERANCE;
        return points.length === 4 && points.every((point, index) => {
            const next = points[(index + 1) % 4];
            const after = points[(index + 2) % 4];
            return (near(point.x, next.x) && near(next.z, after.z)) || (near(point.z, next.z) && near(next.x, after.x));
        });
    }

    static sameGeometry(zone, entity, coordinateSystem) {
        const world = coordinateSystem.transformZone(zone);
        const near = (a, b) => Math.abs(a - b) <= this.TOLERANCE;
        if (entity.kind === 'point') return near(world.cx, entity.x) && near(world.cy, entity.z);
        if (entity.kind === 'trigger') {
            return zone.shape === 'circle' && near(world.cx, entity.x) && near(world.cy, entity.z) && near(world.radius, entity.radius);
        }
        const points = zone.shape === 'circle' ? null : WorkbenchPluginGenerator.outlinePoints(world);
        return !!points && points.length === entity.points.length && entity.closed === !ZoneGeometry.isOpen(zone) &&
            points.every((point, index) => near(point.x, entity.points[index].x) && near(point.z, entity.points[index].z));
    }
}

window.WorldZoneReader = WorldZoneReader;
