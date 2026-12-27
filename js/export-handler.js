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
        const tab = app.tabManager.getActiveTab();
        return {
            coordinateSystem: app.coordinateSystem.getSettings(),
            calibrated: !!tab?.calibrated,
            textureSuffix: Constants.DEFAULT_TEXTURE_SUFFIX,
            resizeToPow2: app.elements.resizePow2.checked,
            annotationMode: document.getElementById('annotationMode')?.value || 'readable',
            baseName: Constants.DEFAULT_EXPORT_FILENAME,
            imageFormat: document.getElementById('imageFormat')?.value || 'png',
            mapName: tab?.sourceName || tab?.name || ''
        };
    }

    static usesWorldCoordinates(format) {
        return !format.startsWith('image');
    }

    /** Tells the user when there is nothing to put in this export. */
    isEmpty(format) {
        const hasZones = this.zoneManager.getZones().length > 0;
        if (hasZones) return false;
        if (ExportHandler.usesWorldCoordinates(format)) {
            this.notificationService?.showAlert('No zones to export!', { title: 'Nothing to Export' });
            return true;
        }
        if (this.imageOverlayManager?.serializeOverlays?.().length) return false;
        this.notificationService?.showAlert('No zones or branding images to export!', { title: 'Nothing to Export' });
        return true;
    }

    export(format, settings = {}) {
        if (this.isEmpty(format)) return;
        const zones = this.zoneManager.getZones();
        const transformedZones = this.prepareZones(zones, settings);

        switch (format) {
            case 'enfusion': this.exportEnfusion(transformedZones, settings); break;
            case 'json': this.exportJSON(transformedZones, settings); break;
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
        if (this.isEmpty('all')) return null;
        const prepared = this.prepareZones(this.zoneManager.getZones(), settings);
        return {
            game: this.buildEnfusionScript(prepared, settings),
            workbench: ScriptGenerator.generateWorkbenchPlugin(prepared, { mapName: settings.mapName }),
            reader: WorkbenchReaderTemplate.source
        };
    }

    transformZone(zone) {
        if (!this.coordinateSystem) {
            return { ...zone };
        }
        return this.coordinateSystem.transformZone(zone);
    }

    exportEnfusion(zones, settings) {
        Utils.downloadFile(this.buildEnfusionScript(zones, settings), 'SCR_ZoneManagerComponent.c', 'text/plain');
    }

    buildEnfusionScript(zones, settings = {}) {
        return ScriptGenerator.generateEnfusionManager(zones, this.getEnfusionType, this.hexToInt, this.escapeString, settings);
    }

    exportJSON(zones, { coordinateSystem, calibrated } = {}) {
        const map = coordinateSystem ? { coordinateSystem: { ...coordinateSystem, calibrated: !!calibrated } } : {};
        const data = { version: "1.3.2", generated: new Date().toISOString(), ...map, zones: zones.map(z => ({...z, bounds: z.points ? Utils.getPolygonBounds(z.points) : null})) };
        Utils.downloadFile(JSON.stringify(data, null, 2), 'zones.json', 'application/json');
    }

    exportImage(settings = {}) {
        const canvas = this.renderer.exportAsImage(settings);
        if (!canvas) {
            this.notificationService?.showAlert('Open the map first. The image is drawn at the size of the map.', { title: 'No Map Open' });
            return;
        }
        const finalCanvas = settings.resizeToPow2 ? this.resizeToPowerOf2(canvas) : canvas;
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
        this.exportEnfusion(zones, settings);
        this.exportJSON(zones, settings);
        this.exportImage(settings);
    }

    resizeToPowerOf2(canvas) {
        const { width: w, height: h } = ExportImageOptions.outputSize(canvas.width, canvas.height, true);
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
