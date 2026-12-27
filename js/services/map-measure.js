/**
 * Map Measure
 *
 * Pure rules for distance, bearing, area and grid references. Points are in
 * map pixels (y grows south), and `scale` is metres per pixel. Bearings are
 * from grid north (Enfusion +Z), clockwise.
 *
 * Grid references work like the in-game map: "048 062" is the 100 m square
 * that starts at X 4800, Z 6200. More digits mean a smaller square.
 */
const MapMeasure = {
    MILS: 6400,

    /** Degrees, 0 to 360. */
    bearing(from, to) {
        const degrees = Math.atan2(to.x - from.x, from.y - to.y) * 180 / Math.PI;
        return (degrees + 360) % 360;
    },

    formatBearing(degrees) {
        // Rounding can reach 360, which is written as north.
        const whole = Math.round(degrees) % 360;
        const mils = Math.round(degrees / 360 * this.MILS) % this.MILS;
        return `${String(whole).padStart(3, '0')}° / ${String(mils).padStart(4, '0')} mil`;
    },

    formatDistance(metres, unit = 'm') {
        if (unit === 'm' && metres >= 1000) return `${(metres / 1000).toFixed(2)} km`;
        return `${metres < 10 ? metres.toFixed(1) : Math.round(metres)} ${unit}`;
    },

    formatArea(squareMetres, unit = 'm') {
        if (unit === 'm' && squareMetres >= 1e6) return `${(squareMetres / 1e6).toFixed(2)} km²`;
        return `${Math.round(squareMetres).toLocaleString('en-GB')} ${unit}²`;
    },

    pathLength(points) {
        return points.slice(1).reduce((sum, point, index) => sum + Utils.distance(points[index], point), 0);
    },

    polygonArea(points) {
        return Math.abs(points.reduce((sum, point, index) => {
            const next = points[(index + 1) % points.length];
            return sum + point.x * next.y - next.x * point.y;
        }, 0)) / 2;
    },

    /** Metres and mil for a calibrated map. Without a scale there are only pixels. */
    unit(settings) {
        return TabManager.isUncalibrated(settings) ? 'px' : 'm';
    },

    /** Size of a zone in words, or '' for a marker. */
    describeZone(zone, settings) {
        const { scale } = settings;
        const unit = this.unit(settings);
        const text = (length, area) => (area === undefined
            ? `Length: ${this.formatDistance(length * scale, unit)}`
            : `Area: ${this.formatArea(area * scale * scale, unit)}, edge ${this.formatDistance(length * scale, unit)}`);
        if (!zone.shape || zone.shape === 'marker') return '';
        if (zone.shape === 'circle') return text(2 * Math.PI * zone.radius, Math.PI * zone.radius ** 2);
        if (zone.shape === 'rectangle') return text(2 * (zone.width + zone.height), zone.width * zone.height);
        const points = ZoneGeometry.pathPoints(zone);
        if (points.length < 2) return '';
        if (ZoneGeometry.isOpen(zone)) return text(this.pathLength(points));
        return text(this.pathLength([...points, points[0]]), this.polygonArea(points));
    },

    // ==================== GRID REFERENCES ====================

    formatGrid({ x, z }) {
        const digits = value => String(Math.floor(value / 100)).padStart(3, '0');
        return x < 0 || z < 0 ? '' : `${digits(x)} ${digits(z)}`;
    },

    /**
     * Read "048 062", "048062", "0485 0621" as a grid reference, and
     * "4850, 6210" (with a comma) or "x 4850 z 6210" as metres.
     * @returns {{x: number, z: number, size: number}|null} the middle of the
     * square and its size, or an exact place with size 0
     */
    parsePlace(text) {
        const value = String(text ?? '').trim();
        const metres = /^x?\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*(?:,\s*z?|\s+z)\s*[:=]?\s*(-?\d+(?:\.\d+)?)$/i.exec(value);
        if (metres) return { x: Number(metres[1]), z: Number(metres[2]), size: 0 };

        const parts = /^(\d+)[\s/-]+(\d+)$/.exec(value);
        const joined = /^\d+$/.test(value) && value.length % 2 === 0 ? [null, value.slice(0, value.length / 2), value.slice(value.length / 2)] : null;
        const [, east, north] = parts || joined || [];
        if (!east || east.length !== north.length || east.length < 2 || east.length > 5) return null;
        const size = 10 ** (5 - east.length);
        return { x: (Number(east) + 0.5) * size, z: (Number(north) + 0.5) * size, size };
    }
};

window.MapMeasure = MapMeasure;
