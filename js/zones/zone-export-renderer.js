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

    /** @param {Object} settings  `size` draws the whole map area at another size, for a texture */
    exportAsImage(settings = {}) {
        if (!this.core.mapImage) return null;

        const { mapWidth, mapHeight } = this.core;
        const { width, height } = settings.size || { width: mapWidth, height: mapHeight };
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = width;
        exportCanvas.height = height;
        const ctx = exportCanvas.getContext('2d');

        ctx.clearRect(0, 0, width, height);
        if (settings.size) ctx.scale(width / mapWidth, height / mapHeight);

        const unit = ExportImageOptions.annotationScale(settings.annotationMode, this.core);
        if (settings.includeMap) this.paintMap(ctx, unit);

        // Same order as the editor: bottom layer first, each zone with its label.
        this.paintLayers(ctx, unit, this.getLayers?.() || [
            ...this.manager.getZones().map(item => ({ kind: 'zone', item })),
            { kind: 'overlay' }
        ]);
        return exportCanvas;
    }

    /** The map and its terrain, in map pixels. `part` limits terrain to what will be seen. */
    paintMap(ctx, unit, part) {
        ctx.drawImage(this.core.mapImage, 0, 0, this.core.mapWidth, this.core.mapHeight);
        this.drawTerrain?.(ctx, unit, part);
    }

    /** Layers in map pixels, first one at the bottom. */
    paintLayers(ctx, unit, layers) {
        const metresPerPixel = this.core.coordinateSystem?.getSettings().scale;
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
    }
}

window.ZoneExportRenderer = ZoneExportRenderer;
