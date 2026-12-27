/**
 * ARMOZE Map Overlay Zone Editor
 * Main Application Logic - Orchestrator
 */

class ZoneEditorApp {
    constructor() {
        this.elements = this.getElements();
        this.initCore();
        this.initServices();
        this.initUI();
        
        this.selectedZoneIds = []; // For multi-select
        this.zoomTimeout = null;
        this.init();
    }

    getElements() {
        return {
            canvasContainer: document.getElementById('canvasContainer'),
            canvas: document.getElementById('mapCanvas'),
            uploadPrompt: document.getElementById('uploadPrompt'),
            btnUpload: document.getElementById('btnUpload'),
            fileInput: document.getElementById('fileInput'),
            overlayImageInput: document.getElementById('overlayImageInput'),
            localMapList: document.getElementById('localMapList'),
            tabBar: document.getElementById('tabBar'),
            coordX: document.getElementById('coordX'),
            coordY: document.getElementById('coordY'),
            mapInfo: document.getElementById('mapInfo'),
            worldInfo: document.getElementById('worldInfo'),
            zoomIndicator: document.getElementById('zoomIndicator'),
            btnUndo: document.getElementById('btnUndo'),
            btnRedo: document.getElementById('btnRedo'),
            btnSaveProject: document.getElementById('btnSaveProject'),
            btnLoadProject: document.getElementById('btnLoadProject'),
            projectInput: document.getElementById('projectInput'),
            btnExport: document.getElementById('btnExport'),
            btnAddOverlayImage: document.getElementById('btnAddOverlayImage'),
            btnZoomIn: document.getElementById('btnZoomIn'),
            btnZoomOut: document.getElementById('btnZoomOut'),
            btnFitView: document.getElementById('btnFitView'),
            zoneCount: document.getElementById('zoneCount'),
            zoneList: document.getElementById('zoneList'),
            zoneCoords: document.getElementById('zoneCoords'),
            layersSection: document.getElementById('layersSection'),
            zoneDataSection: document.getElementById('zoneDataSection'),
            zonePanelResizer: document.getElementById('zonePanelResizer'),
            exportModal: document.getElementById('exportModal'),
            btnCloseExport: document.getElementById('btnCloseExport'),
            btnCancelExport: document.getElementById('btnCancelExport'),
            btnConfirmExport: document.getElementById('btnConfirmExport'),
            mapScale: document.getElementById('mapScale'),
            originX: document.getElementById('originX'),
            originZ: document.getElementById('originZ'),
            textureSuffix: document.getElementById('textureSuffix'),
            resizePow2: document.getElementById('resizePow2'),
            baseName: document.getElementById('baseName'),
            btnOpenGridSettings: document.getElementById('btnOpenGridSettings'),
            toolbar: document.querySelector('.toolbar')
        };
    }

    initCore() {
        this.core = new CanvasCore(this.elements.canvas, this.elements.canvasContainer);
        this.zoneManager = new ZoneManager(() => this.requestRender());
        this.imageOverlayManager = new ImageOverlayManager(() => this.requestRender());
        this.imageOverlayManager.hydrateCore(this.core);
        this.layerOrderService = new LayerOrderService(this.zoneManager, this.imageOverlayManager, () => this.requestRender());
        this.layerOrderService.ensureLayerOrders({ persist: true });
        this.toolManager = new ToolManager(this.core, this.zoneManager, this.imageOverlayManager, this.layerOrderService);
        this.eventHandler = new EventHandler(this.core, this.toolManager, this.zoneManager, this.imageOverlayManager);
        this.renderer = new ZoneRenderer(this.core, this.zoneManager, this.imageOverlayManager, this.layerOrderService);
    }

    initServices() {
        this.historyManager = new HistoryManager(
            () => this.getEditorState(),
            (state) => {
                this.zoneManager.zones = state?.zones || [];
                this.zoneManager.selectedZoneId = null;
                this.imageOverlayManager.setOverlays(state?.overlays || [], { persist: true, keepSelection: false });
                this.layerOrderService.ensureLayerOrders({ persist: true });
                this.imageOverlayManager.selectOverlay(null, { render: false });
                this.core.requestRender();
                this.zoneManager.saveToStorage();
                this.tabManager.markActiveTabDirty();
                this.zoneListUI.updateZoneList();
                this.zonePropertiesUI.showZoneProperties(null);
            }
        );
        this.historyManager.onHistoryChanged = () => this.updateUI();

        // NotificationService is constructed before services that may emit dialogs.
        this.notificationService = new NotificationService(this);
        this.coordinateSystem = new CoordinateSystemService(this.core, () => this.refreshCoordinateUI());
        this.core.coordinateSystem = this.coordinateSystem;
        this.projectManager = new ProjectManager(this);
        this.sessionRecovery = new SessionRecovery(this);
        this.unsavedWorkGuard = new UnsavedWorkGuard(this);
        this.fileHandler = new FileHandler(this);
        this.exportHandler = new ExportHandler(this.core, this.zoneManager, this.renderer, this.imageOverlayManager, this.notificationService, this.coordinateSystem);
        this.calibrationService = new CalibrationService(this);
        this.gridSettingsService = new GridSettingsService(this);
        this.officialCalibrationService = new OfficialCalibrationService(this);
        this.extractorService = new MapExtractorService(this);
        this.hotkeyManager = new HotkeyManager(this);
    }

    initUI() {
        this.tabManager = new TabManager(this);
        this.zoneListUI = new ZoneListUI(this);
        this.zonePropertiesUI = new ZonePropertiesUI(this);
        this.themedColorPicker = new ThemedColorPicker();
        this.themedSelect = new ThemedSelect();
        this.themedTooltip = new ThemedTooltip();
        this.toolbarUI = new ToolbarUI(this, this.elements.toolbar);
        this.windowControls = new WindowControls(this);
        this.feedbackUI = new FeedbackUI(this);
        this.mapBrowserUI = new MapBrowserUI(this);
        this.extractorUI = new MapExtractorUI(this);
        this.contextMenu = new ContextMenu(this);
    }

    init() {
        this.themedColorPicker.init();
        this.themedSelect.init();
        this.themedTooltip.init();
        this.windowControls.init();
        this.tabManager.init(this.elements.tabBar);
        this.zoneListUI.init({
            zoneCount: this.elements.zoneCount,
            zoneList: this.elements.zoneList,
            zoneCoords: this.elements.zoneCoords,
            layersSection: this.elements.layersSection,
            zoneDataSection: this.elements.zoneDataSection,
            zonePanelResizer: this.elements.zonePanelResizer
        });
        this.zonePropertiesUI.init({
            floatingControls: document.getElementById('floatingZoneControls'),
            floatingZoneName: document.getElementById('floatingZoneName'),
            quickZoneColor: document.getElementById('quickZoneColor'),
            btnFloatDuplicate: document.getElementById('btnFloatDuplicate'),
            btnFloatDelete: document.getElementById('btnFloatDelete'),
            btnFloatClose: document.getElementById('btnFloatClose'),
            quickChip: document.getElementById('zoneQuickChip'),
            quickZoneName: document.getElementById('zoneQuickName'),
            btnQuickDuplicate: document.getElementById('btnQuickDuplicate'),
            btnQuickDelete: document.getElementById('btnQuickDelete'),
            btnQuickOpenInspector: document.getElementById('btnQuickOpenInspector')
        });
        this.calibrationService.init({
            calibrationModal: document.getElementById('calibrationModal'),
            btnOpenCalibration: document.getElementById('btnOpenCalibration'),
            btnCloseCalibration: document.getElementById('btnCloseCalibration'),
            btnCancelCalibration: document.getElementById('btnCancelCalibration'),
            worldSizeWidth: document.getElementById('worldSizeWidth'),
            worldSizeDepth: document.getElementById('worldSizeDepth'),
            btnApplyWorldSize: document.getElementById('btnApplyWorldSize')
        });
        this.gridSettingsService.init();
        this.extractorService.init();
        this.extractorUI.init();
        this.mapBrowserUI.init(this.elements.localMapList);
        this.feedbackUI.init();
        this.toolbarUI.init();
        this.toolManager.setTool('select');
        this.toolbarUI.setActiveTool('select');
        this.hotkeyManager.init();

        this.initializeVersion();
        this.setupEventListeners();
        this.setupCallbacks();
        this.fileHandler.setupDragAndDrop(this.elements.canvasContainer, this.elements.uploadPrompt);
        this.zoneListUI.updateZoneList();
        this.historyManager.reset();
        this.unsavedWorkGuard.init();

        // Check for map parameter in URL
        const urlParams = new URLSearchParams(window.location.search);
        const mapName = urlParams.get('map');
        if (mapName) this.fileHandler.loadLocalMapImage(mapName);
        
        this.setupWindowState();
    }

    setupWindowState() {
        if (window.electronAPI && window.electronAPI.onWindowState) {
            window.electronAPI.onWindowState((state) => {
                document.getElementById('app').classList.toggle('is-maximized', state === 'maximized');
                this.windowControls?.syncMaximizeState(state);
            });
            document.getElementById('app').classList.add('is-maximized');

            if (window.electronAPI.onUpdateAvailable) {
                window.electronAPI.onUpdateAvailable((data) => this.notificationService.showUpdateNotification(data));
            }
            if (window.electronAPI.onUpdateProgress) {
                window.electronAPI.onUpdateProgress((data) => this.notificationService.setUpdateProgress(data?.percent));
            }
            if (window.electronAPI.onUpdateDownloaded) {
                window.electronAPI.onUpdateDownloaded(() => this.notificationService.setUpdateReady());
            }
            if (window.electronAPI.onUpdateError) {
                window.electronAPI.onUpdateError((data) => this.notificationService.setUpdateError(data?.message));
            }
        }
    }

    initializeVersion() {
        const versionLink = document.getElementById('appVersionLink');
        if (versionLink && window.Constants) {
            versionLink.textContent = Constants.APP_VERSION;
            versionLink.href = Constants.GITHUB_URL;
        }
    }

    onMapLoaded(image, filename) {
        return this.sessionRecovery.openMap(filename, image);
    }

    /**
     * Record a finished edit: one undo step, and the tab is unsaved. Call it
     * after the change. Callbacks below cover create, update and delete, so
     * only code that edits the lists directly needs to call this.
     */
    commitEdit() {
        if (this.historyManager.saveHistory()) this.tabManager.markActiveTabDirty();
    }

    getEditorState() {
        this.layerOrderService.ensureLayerOrders({ persist: true });
        return {
            zones: this.zoneManager.getZones(),
            overlays: this.imageOverlayManager.serializeOverlays()
        };
    }

    setupCallbacks() {
        this.core.onRender = () => this.render();
        this.zoneManager.onZoneCreated = (zone) => {
            this.layerOrderService.placeLayerOnTop('zone', zone.id, { render: false });
            this.commitEdit();
            this.zoneListUI.updateZoneList();
            this.toolbarUI.setActiveTool('select');
            this.toolManager.setTool('select');
            this.updateUI();
        };

        this.zoneManager.onZoneSelected = (zone) => {
            if (zone) {
                this.imageOverlayManager.selectOverlay(null, { render: false });
            }
            this.zonePropertiesUI.showZoneProperties(zone);
            this.zoneListUI.updateZoneListSelection();
        };

        this.zoneManager.onZoneUpdated = (zone, options = {}) => {
            this.zonePropertiesUI?.updateZoneDataReadout(zone);

            if (options.live) {
                this.tabManager.markActiveTabDirty();
                return;
            }
            this.commitEdit();

            this.zoneListUI.updateZoneList();
        };
        this.zoneManager.onZoneDeleted = () => {
            this.commitEdit();
            this.zoneListUI.updateZoneList();
            this.updateUI();
        };

        this.imageOverlayManager.onOverlayCreated = () => {
            const overlay = this.imageOverlayManager.getSelectedOverlay();
            if (overlay) {
                this.layerOrderService.placeLayerOnTop('overlay', overlay.id, { render: false });
            }
            this.commitEdit();
            this.zoneListUI.updateZoneList();
            this.updateUI();
        };
        this.imageOverlayManager.onOverlaySelected = (overlay) => {
            if (overlay) {
                this.zoneManager.selectZone(null);
                this.zonePropertiesUI.showOverlayProperties(overlay);
            } else if (!this.zoneManager.selectedZoneId) {
                this.zonePropertiesUI.hideFloatingControls();
            }
            this.zoneListUI.updateZoneListSelection();
        };
        this.imageOverlayManager.onOverlayUpdated = (overlay, options = {}) => {
            if (options.live) {
                this.tabManager.markActiveTabDirty();
                this.zoneListUI.syncOverlayTintControls?.(overlay);
            } else {
                this.commitEdit();
                this.zoneListUI.updateZoneList();
                this.updateUI();
            }
        };
        this.imageOverlayManager.onOverlayDeleted = () => {
            this.commitEdit();
            this.zoneListUI.updateZoneList();
            this.updateUI();
        };

        if (this.toolManager.tools.select) {
            this.toolManager.tools.select.onDragComplete = () => this.commitEdit();
        }

        this.elements.canvas.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const pos = this.core.getMousePos(e);
            const mapPos = this.core.screenToMap(pos.x, pos.y);
            const topLayer = this.toolManager.tools.select?.findTopLayerAtPoint(mapPos);
            const zone = topLayer?.kind === 'zone' ? topLayer.item : null;
            if (zone) this.zoneManager.selectZone(zone.id);
            this.contextMenu.showForCanvas(e, zone);
        });

        this.core.onCoordsChanged = (x, y) => {
            const world = this.coordinateSystem.mapToWorld({ x, y });
            this.elements.coordX.textContent = Utils.formatCoord(world.x);
            this.elements.coordY.textContent = Utils.formatCoord(world.z);
        };

        this.core.onZoomChanged = (zoomPercent) => {
            this.elements.zoomIndicator.textContent = zoomPercent + '%';
            this.elements.zoomIndicator.classList.add('visible');
            clearTimeout(this.zoomTimeout);
            this.zoomTimeout = setTimeout(() => this.elements.zoomIndicator.classList.remove('visible'), 1500);
        };
    }

    requestRender() { this.core.requestRender(); }

    render() {
        if (this.core.renderBase()) {
            this.renderer.drawLayers();
            this.renderer.drawSelection();
            const toolState = this.toolManager.getCurrentDrawState();
            this.renderer.drawSnapPreview(toolState.snapPreview);
            this.renderer.drawCurrentShape(
                toolState.toolName,
                toolState.points,
                toolState.tempShape || { closeLoopHover: toolState.closeLoopHover },
                this.core.snapToGrid(this.eventHandler.lastMousePos || { x: 0, y: 0 })
            );
            if (this.zonePropertiesUI) this.zonePropertiesUI.updateFloatingPosition();
        }
    }

    setupEventListeners() {
        this.elements.btnUpload.addEventListener('click', () => this.elements.fileInput.click());
        this.elements.fileInput.addEventListener('change', (e) => this.fileHandler.handleFileSelect(e));
        this.elements.btnAddOverlayImage.addEventListener('click', () => this.elements.overlayImageInput.click());
        this.elements.overlayImageInput.addEventListener('change', (e) => this.fileHandler.handleOverlayImageSelect(e));

        document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
            btn.addEventListener('click', () => {
                const toolName = btn.dataset.tool;
                this.toolManager.setTool(toolName);
                this.toolbarUI?.setActiveTool(toolName);
            });
        });

        this.elements.btnZoomIn.addEventListener('click', () => this.core.setZoom(0.2));
        this.elements.btnZoomOut.addEventListener('click', () => this.core.setZoom(-0.2));
        this.elements.btnFitView.addEventListener('click', () => this.core.fitToView());

        this.elements.btnUndo.addEventListener('click', () => this.historyManager.undo());
        this.elements.btnRedo.addEventListener('click', () => this.historyManager.redo());

        this.elements.btnSaveProject.addEventListener('click', () => this.projectManager.saveProject());
        this.elements.btnLoadProject.addEventListener('click', () => this.elements.projectInput.click());
        this.elements.projectInput.addEventListener('change', (e) => this.projectManager.handleProjectLoad(e));

        this.elements.btnExport.addEventListener('click', () => this.showExportModal());
        this.elements.btnCloseExport.addEventListener('click', () => this.hideExportModal());
        this.elements.btnCancelExport.addEventListener('click', () => this.hideExportModal());
        this.elements.btnConfirmExport.addEventListener('click', () => this.handleExport());
        [this.elements.mapScale, this.elements.originX, this.elements.originZ].forEach(input => {
            input?.addEventListener('change', () => this.applyCoordinateInputs());
        });

        this.elements.exportModal.addEventListener('click', (e) => {
            if (e.target === this.elements.exportModal) this.hideExportModal();
        });
    }

    showUploadScreen(keepTabs = false) {
        if (!keepTabs) this.elements.tabBar.innerHTML = '';
        this.elements.uploadPrompt.style.display = 'flex';
        this.elements.mapInfo.textContent = "No map loaded";
        this.refreshWorldInfo?.();
        if (!keepTabs) {
            this.core.clearMap();
            this.zoneManager.zones = [];
            this.zoneManager.selectedZoneId = null;
            this.zoneManager.hoveredZoneId = null;
            this.zoneManager.saveToStorage?.();
            this.imageOverlayManager.setOverlays([], { persist: true, keepSelection: false });
            this.layerOrderService.ensureLayerOrders({ persist: true });
            this.historyManager.clear();
        } else {
            this.elements.canvas.classList.remove('visible');
            this.imageOverlayManager.selectOverlay(null, { render: false });
        }
        this.zonePropertiesUI.hideFloatingControls();
        this.zoneListUI.updateZoneList();
        this.updateUI();
    }

    openDocumentation() {
        // A separate window: leaving this page would lose every open tab.
        if (window.electronAPI?.openDocumentation) window.electronAPI.openDocumentation();
        else window.open('docs.html', '_blank', 'noopener');
    }

    showExportModal() {
        this.refreshCoordinateUI();
        this.elements.exportModal.classList.add('visible');
    }
    hideExportModal() { this.elements.exportModal.classList.remove('visible'); }

    refreshCoordinateUI() {
        const settings = this.coordinateSystem.getSettings();
        this.elements.mapScale.value = settings.scale;
        this.elements.originX.value = settings.originX;
        this.elements.originZ.value = settings.originZ;
        this.refreshWorldInfo();
        this.sessionRecovery.recordActiveMap();
        const zone = this.zoneManager.getSelectedZone();
        if (zone) this.zonePropertiesUI?.updateZoneDataReadout(zone);
        this.core.requestRender();
    }

    refreshWorldInfo() {
        const el = this.elements.worldInfo;
        if (!el) return;
        const { mapWidth, mapHeight } = this.core;
        const { scale } = this.coordinateSystem.getSettings();
        const isCalibrated = this.core.mapImage && Number.isFinite(scale) && scale > 0 && scale !== 1;
        el.hidden = !isCalibrated;
        if (!isCalibrated) return;
        const worldWidth = mapWidth * scale;
        const worldDepth = mapHeight * scale;
        el.textContent = `World: ${Math.round(worldWidth)} × ${Math.round(worldDepth)} m`;
        el.title = `${scale.toFixed(4)} metres per pixel`;
    }

    applyCoordinateInputs() {
        try {
            const before = JSON.stringify(this.coordinateSystem.getSettings());
            this.coordinateSystem.setSettings({
                scale: parseFloat(this.elements.mapScale.value),
                originX: parseFloat(this.elements.originX.value),
                originZ: parseFloat(this.elements.originZ.value)
            });
            const tab = this.tabManager.getActiveTab();
            if (tab && before !== JSON.stringify(this.coordinateSystem.getSettings())) {
                tab.calibrated = true;
                this.tabManager.markActiveTabDirty();
            }
            return true;
        } catch (err) {
            this.notificationService?.showAlert(err.message, { title: 'Coordinate Error', tone: 'danger' });
            this.refreshCoordinateUI();
            return false;
        }
    }

    handleExport() {
        if (!this.applyCoordinateInputs()) return;
        const format = document.querySelector('input[name="exportFormat"]:checked').value;
        const settings = {
            coordinateSystem: this.coordinateSystem.getSettings(),
            textureSuffix: this.elements.textureSuffix?.value || Constants.DEFAULT_TEXTURE_SUFFIX,
            resizeToPow2: this.elements.resizePow2?.checked ?? true,
            baseName: this.elements.baseName?.value || Constants.DEFAULT_EXPORT_FILENAME,
            imageFormat: document.getElementById('imageFormat')?.value || 'png'
        };
        this.exportHandler.export(format, settings);
        this.hideExportModal();
    }

    updateUI() {
        this.elements.btnUndo.disabled = !this.historyManager.canUndo();
        this.elements.btnRedo.disabled = !this.historyManager.canRedo();
        this.elements.btnExport.disabled = this.zoneManager.getZones().length === 0 && !this.imageOverlayManager.hasOverlays();
        this.elements.btnAddOverlayImage.disabled = !this.core.mapImage;
    }

    duplicateSelectedZone() {
        const zone = this.zoneManager.getSelectedZone();
        if (!zone) return;
        const newZoneData = Utils.deepClone(zone);
        Utils.offsetZone(newZoneData, 20);
        delete newZoneData.id;
        const newZone = this.zoneManager.createZone(zone.shape, newZoneData);
        this.zoneManager.selectZone(newZone.id);
        this.updateUI();
    }

    duplicateSelectedOverlay() {
        const overlay = this.imageOverlayManager.getSelectedOverlay();
        if (!overlay) return;

        const clone = {
            ...this.imageOverlayManager.serializeOverlay(overlay),
            id: Utils.generateId('overlay'),
            name: `${this.imageOverlayManager.getOverlayDisplayName(overlay)} (Copy)`,
            sourceName: overlay.sourceName,
            x: (overlay.x || 0) + 20,
            y: (overlay.y || 0) + 20,
            image: overlay.image || null
        };
        delete clone.layerOrder;

        const normalizedClone = this.imageOverlayManager.normalizeOverlay(clone);
        this.imageOverlayManager.overlays.push(normalizedClone);
        this.layerOrderService.placeLayerOnTop('overlay', normalizedClone.id, { render: false });
        this.imageOverlayManager.selectOverlay(normalizedClone.id, { render: false });
        this.imageOverlayManager.saveToStorage();
        this.commitEdit();
        this.zoneListUI.updateZoneList();
        this.requestRender();
        this.updateUI();
    }
}

document.addEventListener('DOMContentLoaded', () => { window.app = new ZoneEditorApp(); });
