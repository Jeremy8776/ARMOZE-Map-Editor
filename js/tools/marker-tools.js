/**
 * Marker Tools Module
 * Places mission markers (one click) and draws routes (one click per point).
 * A new marker copies the type and side of the last one, so placing several of
 * a kind does not need the inspector.
 */
class MarkerTool {
    constructor(canvasCore, zoneManager) {
        this.core = canvasCore;
        this.manager = zoneManager;
    }

    onDown(mapPos) {
        const position = this.core.snapToGrid(mapPos);
        const zones = this.manager.getZones();
        const last = zones.findLast(zone => MarkerCatalog.isMarker(zone));
        this.manager.createZone('marker', {
            ...MarkerCatalog.newMarker(zones, last?.markerType, last?.affiliation),
            cx: position.x,
            cy: position.y
        });
    }
}

class RouteTool {
    constructor(canvasCore, zoneManager) {
        this.core = canvasCore;
        this.manager = zoneManager;
        this.drawingPoints = [];
    }

    onDown(mapPos) {
        this.drawingPoints.push(this.core.snapToGrid(mapPos));
        this.core.requestRender();
    }

    onMove() {
        this.core.requestRender();
    }

    onDoubleClick() {
        this.finishShape();
    }

    /** Also called for Enter. The second press of a double-click adds a repeated point. */
    finishShape() {
        const gap = 3 / this.core.zoom;
        const points = this.drawingPoints.filter((point, index, all) => !index || Utils.distance(point, all[index - 1]) > gap);
        this.cancel();
        if (points.length < 2) return;

        const zones = this.manager.getZones();
        const last = zones.findLast(zone => MarkerCatalog.isRoute(zone));
        this.manager.createZone('polyline', { ...MarkerCatalog.newRoute(zones, last?.routeType), points });
    }

    cancel() {
        this.drawingPoints = [];
        this.core.requestRender();
    }
}

window.MarkerTool = MarkerTool;
window.RouteTool = RouteTool;
