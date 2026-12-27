/**
 * Zone Geometry
 *
 * Pure rules for the shapes a zone can have, in map pixels. Hit testing,
 * moving and measuring use these, so a new shape is added in one place.
 *
 * Shapes: circle (cx, cy, radius), rectangle (x, y, width, height),
 * line (x1..y2, mirrored in points), polygon (closed points),
 * polyline (open points, no area) and marker (cx, cy, no size on the map).
 *
 * `unit` is how many map pixels one screen pixel covers.
 */
const ZoneGeometry = {
    FIELDS: ['cx', 'cy', 'radius', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points'],
    /** How close to a path counts as on it, in screen pixels. */
    PATH_REACH: 10,
    /** Shortest side that shows a handle for a new point, in screen pixels. */
    MIDPOINT_SPACE: 36,

    /** A path has no inside: it is hit near its line, and never filled. */
    isOpen(zone) {
        return zone.shape === 'line' || zone.shape === 'polyline';
    },

    /** Points along an open path. */
    pathPoints(zone) {
        return zone.shape === 'line'
            ? [{ x: zone.x1, y: zone.y1 }, { x: zone.x2, y: zone.y2 }]
            : zone.points || [];
    },

    distanceToSegment(point, start, end) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const lengthSquared = dx * dx + dy * dy;
        const t = lengthSquared === 0 ? 0
            : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
        return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
    },

    contains(zone, point, unit = 1) {
        if (zone.shape === 'marker') return MarkerSymbols.contains(zone, point, unit);
        if (zone.shape === 'circle') return Utils.pointInCircle(point, { x: zone.cx, y: zone.cy }, zone.radius);
        if (zone.shape === 'rectangle') return Utils.pointInRect(point, zone);
        if (this.isOpen(zone)) {
            const points = this.pathPoints(zone);
            return points.slice(1).some((end, index) => this.distanceToSegment(point, points[index], end) <= this.PATH_REACH * unit);
        }
        return !!zone.points && Utils.pointInPolygon(point, zone.points);
    },

    /** The point that snaps to the grid when the zone is moved. */
    anchor(zone) {
        if (zone.shape === 'circle' || zone.shape === 'marker') return { x: zone.cx, y: zone.cy };
        if (zone.shape === 'line') return { x: zone.x1, y: zone.y1 };
        if (zone.shape === 'rectangle') return { x: zone.x, y: zone.y };
        return Utils.getPolygonBounds(zone.points) || { x: 0, y: 0 };
    },

    /** The box around the shape. A marker is a point, because its symbol has no size on the map. */
    bounds(zone) {
        const { cx, cy, x, y, width, height } = zone;
        if (zone.shape === 'marker') return { x: cx, y: cy, width: 0, height: 0 };
        if (zone.shape === 'circle') {
            return { x: cx - zone.radius, y: cy - zone.radius, width: zone.radius * 2, height: zone.radius * 2 };
        }
        if (zone.shape === 'rectangle') return { x, y, width, height };
        return Utils.getPolygonBounds(this.pathPoints(zone)) || { x: 0, y: 0, width: 0, height: 0 };
    },

    /** Shapes whose points can be added and removed. */
    hasEditablePoints(zone) {
        return !!zone?.points && (zone.shape === 'polygon' || zone.shape === 'polyline');
    },

    /** Fewest points that still make the shape. */
    minPoints(zone) {
        return zone.shape === 'polyline' ? 2 : 3;
    },

    /** Middle of each side at least `minLength` long. `index` is where a new point there goes. */
    midpoints(zone, minLength = 0) {
        if (!this.hasEditablePoints(zone)) return [];
        const { points } = zone;
        const sides = this.isOpen(zone) ? points.length - 1 : points.length;
        return Array.from({ length: sides }, (_, side) => {
            const start = points[side];
            const end = points[(side + 1) % points.length];
            return { index: side + 1, x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, length: Utils.distance(start, end) };
        }).filter(({ length }) => length >= minLength);
    },

    /** Points that can be dragged to change the shape. Rectangle: clockwise from the top left. */
    handles(zone) {
        const { cx, cy, radius, x, y, width, height } = zone;
        if (zone.shape === 'circle') {
            return [{ x: cx + radius, y: cy }, { x: cx - radius, y: cy }, { x: cx, y: cy + radius }, { x: cx, y: cy - radius }];
        }
        if (zone.shape === 'rectangle') {
            return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
        }
        return zone.points || [];
    },

    /** Copy of the zone with this geometry and none of its old geometry. */
    replace(zone, geometry) {
        const next = { ...zone };
        this.FIELDS.forEach(field => delete next[field]);
        return { ...next, ...geometry };
    }
};

window.ZoneGeometry = ZoneGeometry;
