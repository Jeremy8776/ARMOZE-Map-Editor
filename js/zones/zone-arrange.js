/**
 * Zone Arrange
 *
 * Pure rules for lining zones up. Each function returns a Map of zone id to
 * the {dx, dy} that moves it, in map pixels, and leaves out zones that are
 * already in place. Nothing is moved here.
 *
 * Locked zones never move. When the selection has some, the others line up
 * with them, so a locked zone works as the reference.
 */
const ZoneArrange = {
    /** How far along its size each edge of a zone is. */
    ALIGN: {
        left: ['x', 0], centerX: ['x', 0.5], right: ['x', 1],
        top: ['y', 0], centerY: ['y', 0.5], bottom: ['y', 1]
    },
    SIZE: { x: 'width', y: 'height' },

    union(boxes) {
        const x = Math.min(...boxes.map(box => box.x));
        const y = Math.min(...boxes.map(box => box.y));
        return {
            x, y,
            width: Math.max(...boxes.map(box => box.x + box.width)) - x,
            height: Math.max(...boxes.map(box => box.y + box.height)) - y
        };
    },

    move(axis, distance) {
        return axis === 'x' ? { dx: distance, dy: 0 } : { dx: 0, dy: distance };
    },

    /** Skips moves too small to be real, which would make an empty undo step. */
    toMoves(entries) {
        return new Map(entries.filter(([, { dx, dy }]) => Math.hypot(dx, dy) > 1e-6));
    },

    align(zones, edge) {
        if (zones.length < 2) return new Map();
        const [axis, part] = this.ALIGN[edge];
        const size = this.SIZE[axis];
        const at = box => box[axis] + box[size] * part;
        const fixed = zones.filter(zone => zone.locked);
        const target = at(this.union((fixed.length ? fixed : zones).map(zone => ZoneGeometry.bounds(zone))));
        return this.toMoves(zones.filter(zone => !zone.locked)
            .map(zone => [zone.id, this.move(axis, target - at(ZoneGeometry.bounds(zone)))]));
    },

    /** Equal gaps between neighbours. The first and last zone stay where they are. */
    distribute(zones, axis) {
        const size = this.SIZE[axis];
        const items = zones.filter(zone => !zone.locked)
            .map(zone => ({ id: zone.id, box: ZoneGeometry.bounds(zone) }))
            .sort((a, b) => (a.box[axis] + a.box[size] / 2) - (b.box[axis] + b.box[size] / 2));
        if (items.length < 3) return new Map();
        const first = items[0].box;
        const last = items[items.length - 1].box;
        const used = items.slice(1, -1).reduce((sum, { box }) => sum + box[size], 0);
        const gap = (last[axis] - (first[axis] + first[size]) - used) / (items.length - 1);
        let next = first[axis] + first[size] + gap;
        return this.toMoves(items.slice(1, -1).map(({ id, box }) => {
            const distance = next - box[axis];
            next += box[size] + gap;
            return [id, this.move(axis, distance)];
        }));
    }
};

window.ZoneArrange = ZoneArrange;
