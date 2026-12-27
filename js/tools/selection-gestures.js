/**
 * Selection Gestures
 *
 * The parts of the Select tool that work on more than one zone, or on single
 * points: Shift-click, the selection box, and adding and removing points.
 * SelectTool decides when each one runs.
 */
class SelectionGestures {
    constructor(tool) {
        this.tool = tool;
        this.reset();
    }

    get manager() { return this.tool.manager; }

    reset() {
        this.box = null;
        this.newPoint = null;
    }

    /** The one selected zone when its shape can be edited, else null. */
    editableZone() {
        const zone = this.manager.getSelectedZone();
        return zone && !zone.locked && this.manager.selectedZoneIds.length === 1 ? zone : null;
    }

    // ==================== SELECTING ====================

    toggleAt(mapPos) {
        const layer = this.tool.findTopLayerAtPoint(mapPos);
        const zone = layer?.kind === 'zone' ? layer.item : this.tool.findZoneLabelAtPoint(mapPos);
        if (!zone) return false;
        this.manager.toggleSelected(zone.id);
        return true;
    }

    startBox(mapPos, keep = []) {
        this.box = { start: mapPos, end: mapPos, keep };
    }

    /** The selection box as a rectangle in map pixels. */
    boxRect() {
        if (!this.box) return null;
        const { start, end } = this.box;
        return {
            x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
            width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y)
        };
    }

    /** Select the zones that are completely inside the box. */
    finishBox() {
        const rect = this.boxRect();
        const { keep } = this.box;
        this.box = null;
        if (rect.width * this.tool.core.zoom < 4 && rect.height * this.tool.core.zoom < 4) return;
        const inside = this.manager.getZones().filter(zone => {
            if (!zone.visible || zone.locked) return false;
            const bounds = ZoneGeometry.bounds(zone);
            return Utils.pointInRect(bounds, rect)
                && Utils.pointInRect({ x: bounds.x + bounds.width, y: bounds.y + bounds.height }, rect);
        });
        if (inside.length || !keep.length) this.manager.selectZones([...keep, ...inside.map(zone => zone.id)]);
    }

    /** The zone a right-click means, and the menu items for the point under it. */
    menuAt(mapPos) {
        const index = this.removablePointAt(mapPos);
        if (index !== -1) {
            return {
                zone: this.editableZone(),
                items: [{ icon: 'circle-minus', label: 'Remove Point', shortcut: 'Alt+Click', action: () => this.removePoint(index) }]
            };
        }
        const layer = this.tool.findTopLayerAtPoint(mapPos);
        return { zone: layer?.kind === 'zone' ? layer.item : null, items: [] };
    }

    // ==================== POINTS ====================

    /** The middle of a side under the pointer, where dragging makes a new point. */
    midpointAt(mapPos) {
        const zone = this.editableZone();
        if (!zone) return null;
        const reach = 9 / this.tool.core.zoom;
        return ZoneGeometry.midpoints(zone, ZoneGeometry.MIDPOINT_SPACE / this.tool.core.zoom)
            .find(point => Utils.distance(point, mapPos) < reach) || null;
    }

    /** The point is only made once the pointer moves, so a click changes nothing. */
    insertNewPoint(zone) {
        if (!this.newPoint) return;
        const { index, x, y } = this.newPoint;
        zone.points = [...zone.points.slice(0, index), { x, y }, ...zone.points.slice(index)];
        this.newPoint = null;
    }

    /** Index of a point under the pointer that can be removed, else -1. */
    removablePointAt(mapPos) {
        const zone = this.editableZone();
        if (!ZoneGeometry.hasEditablePoints(zone)) return -1;
        return zone.points.length > ZoneGeometry.minPoints(zone) ? this.tool.findHandleAtPoint(mapPos) : -1;
    }

    removePoint(index) {
        const zone = this.editableZone();
        if (!zone) return;
        this.manager.updateZone(zone.id, { points: zone.points.filter((_, other) => other !== index) });
    }
}

window.SelectionGestures = SelectionGestures;
