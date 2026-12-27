/**
 * Export Handler - Orchestrates various export formats
 */
class ExportHandler {
    constructor(core, zoneManager, renderer, imageOverlayManager = null, notificationService = null, coordinateSystem = null) {
        this.core = core;
        this.zoneManager = zoneManager;
        this.renderer = renderer;
        this.imageOverlayManager = imageOverlayManager;
        this.notificationService = notificationService;
        this.coordinateSystem = coordinateSystem;
    }

    /** Settings from the export window and the open map. */
    static readSettings(app) {
        const { textureSuffix, resizePow2, baseName } = app.elements;
        const tab = app.tabManager.getActiveTab();
        return {
            coordinateSystem: app.coordinateSystem.getSettings(),
            textureSuffix: textureSuffix?.value || Constants.DEFAULT_TEXTURE_SUFFIX,
            resizeToPow2: resizePow2?.checked ?? true,
            baseName: baseName?.value || Constants.DEFAULT_EXPORT_FILENAME,
            imageFormat: document.getElementById('imageFormat')?.value || 'png',
            mapName: tab?.sourceName || tab?.name || ''
        };
    }

    export(format, settings = {}) {
        const zones = this.zoneManager.getZones();
        const overlays = this.imageOverlayManager?.serializeOverlays?.() || [];
        const needsZoneGeometry = format === 'enfusion' || format === 'json' || format === 'workbench' || format === 'all';
        if (needsZoneGeometry && zones.length === 0) {
            this.notificationService?.showAlert('No zones to export!', { title: 'Nothing to Export' });
            return;
        }
        if (!needsZoneGeometry && zones.length === 0 && overlays.length === 0) {
            this.notificationService?.showAlert('No zones or branding images to export!', { title: 'Nothing to Export' });
            return;
        }

        const transformedZones = this.prepareZones(zones, settings);

        switch (format) {
            case 'enfusion': this.exportEnfusion(transformedZones); break;
            case 'json': this.exportJSON(transformedZones); break;
            case 'image': this.exportImage(settings); break;
            case 'image_with_map': this.exportImage({ ...settings, includeMap: true, baseName: (settings.baseName || 'map_overlay') + '_full' }); break;
            case 'workbench': this.exportWorkbenchPlugin(transformedZones, settings.mapName); break;
            case 'all': this.exportAll(transformedZones, settings); break;
        }
    }

    /** Zones in world metres, bottom layer first so exported code knows which is on top. */
    prepareZones(zones, settings = {}) {
        if (settings.coordinateSystem) {
            this.coordinateSystem?.setSettings(settings.coordinateSystem, { notify: false });
        }
        return [...zones]
            .sort((a, b) => (a.layerOrder || 0) - (b.layerOrder || 0))
            .map(zone => this.transformZone(zone));
    }

    /** Both scripts a mod needs, or null after telling the user there are no zones. */
    buildModScripts(settings = {}) {
        const zones = this.zoneManager.getZones();
        if (zones.length === 0) {
            this.notificationService?.showAlert('No zones to export!', { title: 'Nothing to Export' });
            return null;
        }
        const prepared = this.prepareZones(zones, settings);
        return {
            game: this.buildEnfusionScript(prepared),
            workbench: ScriptGenerator.generateWorkbenchPlugin(prepared, { mapName: settings.mapName })
        };
    }

    transformZone(zone) {
        if (!this.coordinateSystem) {
            return { ...zone };
        }
        return this.coordinateSystem.transformZone(zone);
    }

    exportEnfusion(zones) {
        Utils.downloadFile(this.buildEnfusionScript(zones), 'SCR_ZoneManagerComponent.c', 'text/plain');
    }

    buildEnfusionScript(zones) {
        return ScriptGenerator.generateEnfusionManager(zones, this.getEnfusionType, this.hexToInt, this.escapeString);
    }

    exportJSON(zones) {
        const data = { version: "1.3.2", generated: new Date().toISOString(), zones: zones.map(z => ({...z, bounds: z.points ? Utils.getPolygonBounds(z.points) : null})) };
        Utils.downloadFile(JSON.stringify(data, null, 2), 'zones.json', 'application/json');
    }

    exportImage(settings = {}) {
        const canvas = this.renderer.exportAsImage(settings);
        if (!canvas) return;
        const finalCanvas = settings.resizeToPow2 !== false ? this.resizeToPowerOf2(canvas) : canvas;
        const fmt = settings.imageFormat === 'tiff' ? 'tiff' : 'png';
        const ext = fmt === 'tiff' ? '.tiff' : '.png';
        const filename = `${settings.baseName || 'zone_overlay'}${settings.textureSuffix || '_A'}${ext}`;
        try {
            Utils.downloadCanvas(finalCanvas, filename, fmt);
        } catch (err) {
            this.notificationService?.showAlert(err.message || 'Image export failed.', { title: 'Export Failed', tone: 'danger' });
        }
    }

    exportWorkbenchPlugin(zones, mapName) {
        const script = ScriptGenerator.generateWorkbenchPlugin(zones, { mapName });
        Utils.downloadFile(script, 'ARMOZE_ImportZonesPlugin.c', 'text/plain');
    }

    exportAll(zones, settings = {}) {
        this.exportEnfusion(zones);
        this.exportJSON(zones);
        this.exportImage(settings);
    }

    resizeToPowerOf2(canvas) {
        const nextPow2 = (n) => Math.pow(2, Math.ceil(Math.log2(n)));
        const w = nextPow2(canvas.width), h = nextPow2(canvas.height);
        if (w === canvas.width && h === canvas.height) return canvas;
        const res = document.createElement('canvas');
        res.width = w; res.height = h;
        res.getContext('2d').drawImage(canvas, 0, 0, w, h);
        return res;
    }

    getEnfusionType(id) { return `"${(id || 'custom').replace(/[^A-Za-z0-9_]/g, '_').toLowerCase()}"`; }
    hexToInt(hex) { return parseInt(hex.replace('#', ''), 16); }
    escapeString(str) { return String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' '); }
}

window.ExportHandler = ExportHandler;
