/**
 * Loads the real editor state classes into one context with a stub DOM, so
 * tests cover how tabs, history, zones, projects and recovery work together.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const FILES = [
    'js/constants.js', 'js/utils.js', 'js/zones/range-rings.js', 'js/zones/marker-catalog.js', 'js/services/project-sanitizer.js',
    'js/zones/zone-geometry.js', 'js/zones/zone-arrange.js', 'js/zones/zone-style.js', 'js/zones/zone-manager.js', 'js/overlays/image-overlay-color-utils.js',
    'js/overlays/image-overlay-manager.js', 'js/services/layer-order-service.js', 'js/services/layer-actions.js',
    'js/services/history-manager.js', 'js/services/coordinate-system-service.js', 'js/services/map-measure.js',
    'js/services/calibration-service.js', 'js/services/official-calibration-service.js',
    'js/services/briefing-model.js', 'js/services/project-manager.js', 'js/services/session-recovery.js',
    'js/services/unsaved-work-guard.js', 'js/ui/tab-manager.js',
    'js/context-menu.js', 'js/app.js'
];

function element() {
    return {
        style: {}, textContent: '', innerHTML: '', value: '',
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {}, querySelectorAll: () => [], querySelector: () => null
    };
}

function createEditor({ storage = {}, answers = [], electronAPI = null } = {}) {
    const context = {
        console: { ...console, error() {}, warn() {} },
        structuredClone, setTimeout, clearTimeout, URL, URLSearchParams,
        Image: class { set src(value) { this.source = value; } },
        Blob: class {},
        localStorage: {
            getItem: key => (key in storage ? storage[key] : null),
            setItem: (key, value) => { storage[key] = String(value); },
            removeItem: key => { delete storage[key]; }
        },
        document: { addEventListener() {}, getElementById: () => null, createElement: element, body: element() }
    };
    context.window = context;
    context.addEventListener = () => {};
    if (electronAPI) context.electronAPI = electronAPI;
    vm.createContext(context);
    for (const file of FILES) {
        vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
    }
    vm.runInContext('window.ZoneEditorApp = ZoneEditorApp;', context);

    const app = Object.create(context.ZoneEditorApp.prototype);
    const asked = [];
    const toasts = [];
    const noop = () => {};
    app.elements = new Proxy({}, { get: (target, key) => (target[key] ||= element()) });
    app.core = {
        mapImage: null, mapWidth: 0, mapHeight: 0, zoom: 1, panX: 0, panY: 0, requestRender: noop,
        loadMap(image) { this.mapImage = image; this.mapWidth = image.width; this.mapHeight = image.height; },
        clearMap() { this.mapImage = null; this.mapWidth = 0; this.mapHeight = 0; }
    };
    app.zoneManager = new context.ZoneManager(noop);
    app.imageOverlayManager = new context.ImageOverlayManager(noop);
    app.layerOrderService = new context.LayerOrderService(app.zoneManager, app.imageOverlayManager);
    app.notificationService = {
        showConfirm: async (message) => { asked.push(message); return answers.shift() ?? false; },
        showToast: message => toasts.push(message),
        showAlert: async message => { toasts.push(message); }
    };
    app.zoneListUI = { updateZoneList: noop, updateZoneListSelection: noop };
    app.zonePropertiesUI = { showZoneProperties: noop, showOverlayProperties: noop, hideFloatingControls: noop, updateZoneDataReadout: noop };
    app.toolbarUI = { setActiveTool: noop };
    app.toolManager = { setTool: noop, tools: { select: {} } };
    app.historyManager = new context.HistoryManager(() => app.getEditorState(), () => {});
    // Use the app's own restore callback rather than a copy of it.
    const source = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').replace(/\r\n/g, '\n');
    const restore = source.match(/this\.historyManager = new HistoryManager\(\n\s+\(\) => this\.getEditorState\(\),\n([\s\S]*?)\n        \);/)[1];
    app.historyManager.setZones = vm.runInContext(`(function () { return ${restore.trim()}; })`, context).call(app);
    app.coordinateSystem = new context.CoordinateSystemService(app.core, () => app.refreshCoordinateUI());
    app.projectManager = new context.ProjectManager(app);
    app.sessionRecovery = new context.SessionRecovery(app);
    app.unsavedWorkGuard = new context.UnsavedWorkGuard(app);
    app.calibrationService = new context.CalibrationService(app);
    app.officialCalibrationService = new context.OfficialCalibrationService(app);
    app.tabManager = new context.TabManager(app);
    app.layerActions = new context.LayerActions(app);
    app.contextMenu = Object.create(context.ContextMenu.prototype);
    app.contextMenu.app = app;
    app.setupCallbacks();
    app.historyManager.reset();

    return {
        app, context, storage, asked, toasts,
        openMap: (name, width = 100, height = 100) => app.onMapLoaded({ width, height }, name),
        addZone: (name = 'Z', extra = {}) => app.zoneManager.createZone('circle', { name, cx: 5, cy: 5, radius: 2, ...extra }),
        zoneNames: () => Array.from(app.zoneManager.getZones(), zone => zone.name),
        loadProject: async (data) => {
            context.FileReader = class {
                readAsText() { this.done = this.onload({ target: { result: JSON.stringify(data) } }); context.lastLoad = this.done; }
            };
            app.projectManager.handleProjectLoad({ target: { files: [{}], value: '' } });
            await context.lastLoad;
        }
    };
}

module.exports = { createEditor };
