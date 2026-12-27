/**
 * Zone Geometry
 *
 * Pure rules for the shapes a zone can have, in map pixels. Hit testing,
 * moving and measuring use these, so a new shape is added in one place.
 *
 * Shapes: circle (cx, cy, radius), rectangle (x, y, width, height),
 * line (x1..y2, mirrored in points), polygon (closed points) and
 * polyline (open points, no area).
 */
const ZoneGeometry = {
    FIELDS: ['cx', 'cy', 'radius', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points'],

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

    /** @param {number} tolerance  how close to a path counts as on it */
    contains(zone, point, tolerance = 0) {
        if (zone.shape === 'circle') return Utils.pointInCircle(point, { x: zone.cx, y: zone.cy }, zone.radius);
        if (zone.shape === 'rectangle') return Utils.pointInRect(point, zone);
        if (this.isOpen(zone)) {
            const points = this.pathPoints(zone);
            return points.slice(1).some((end, index) => this.distanceToSegment(point, points[index], end) <= tolerance);
        }
        return !!zone.points && Utils.pointInPolygon(point, zone.points);
    },

    /** Copy of the zone with this geometry and none of its old geometry. */
    replace(zone, geometry) {
        const next = { ...zone };
        this.FIELDS.forEach(field => delete next[field]);
        return { ...next, ...geometry };
    }
};

window.ZoneGeometry = ZoneGeometry;
