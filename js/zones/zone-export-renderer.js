/**
 * Zone Export Renderer
 * Mirrors the live renderer into an export canvas without editor-only chrome.
 */
class ZoneExportRenderer {
    constructor(canvasCore, zoneManager, dependencies) {
        this.core = canvasCore;
        this.manager = zoneManager;
        this.createZonePattern = dependencies.createZonePattern;
        this.drawZoneLabel = dependencies.drawZoneLabel;
        this.drawImageOverlays = dependencies.drawImageOverlays;
        this.getLayers = dependencies.getLayers;
        // Set by the app: terrain belongs to the map picture, not to the overlay.
        this.drawTerrain = null;
    }

    exportAsImage(settings = {}) {
        if (!this.core.mapImage) return null;

        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = this.core.mapWidth;
        exportCanvas.height = this.core.mapHeight;
        const ctx = exportCanvas.getContext('2d');

        ctx.clearRect(0, 0, this.core.mapWidth, this.core.mapHeight);

        const unit = ExportImageOptions.annotationScale(settings.annotationMode, this.core);
        if (settings.includeMap) {
            ctx.drawImage(this.core.mapImage, 0, 0, this.core.mapWidth, this.core.mapHeight);
            this.drawTerrain?.(ctx, unit);
        }

        const metresPerPixel = this.core.coordinateSystem?.getSettings().scale;

        // Same order as the editor: bottom layer first, each zone with its label.
        const layers = this.getLayers?.() || [
            ...this.manager.getZones().map(item => ({ kind: 'zone', item })),
            { kind: 'overlay' }
        ];
        for (const layer of layers) {
            if (layer.kind === 'overlay') {
                this.drawImageOverlays(ctx, {
                    ...(layer.item ? { overlays: [layer.item] } : {}),
                    worldStatic: true,
                    showEditorState: false
                });
            } else if (layer.item.visible) {
                // save/restore stops one zone's dash or cap style leaking on.
                ctx.save();
                ZoneShapePainter.draw(ctx, layer.item, { unit, metresPerPixel, createPattern: this.createZonePattern });
                this.drawZoneLabel(layer.item, ctx, { worldStatic: true, annotationScale: unit });
                ctx.restore();
            }
        }
        return exportCanvas;
    }
}

window.ZoneExportRenderer = ZoneExportRenderer;
