/**
 * Export Dialog UI
 *
 * The export window: coordinate fields, image settings and the checks made
 * before anything with world coordinates leaves the editor. ExportHandler
 * builds the files.
 */
class ExportDialogUI {
    constructor(app) {
        this.app = app;
        this.powerOf2 = {}; // what the user chose, by format
    }

    get elements() { return this.app.elements; }

    init() {
        const { btnExport, btnCloseExport, btnCancelExport, btnConfirmExport, exportModal, mapScale, originX, originZ, resizePow2 } = this.elements;
        btnExport.addEventListener('click', () => this.show());
        btnCloseExport.addEventListener('click', () => this.hide());
        btnCancelExport.addEventListener('click', () => this.hide());
        btnConfirmExport.addEventListener('click', () => this.export());
        exportModal.addEventListener('click', (e) => {
            if (e.target === exportModal) this.hide();
        });
        [mapScale, originX, originZ].forEach(input => input?.addEventListener('change', () => this.applyCoordinateInputs()));
        exportModal.querySelectorAll('input[name="exportFormat"]').forEach(input => {
            input.addEventListener('change', () => this.formatChanged());
        });
        resizePow2.addEventListener('change', () => {
            this.powerOf2[this.format] = resizePow2.checked;
            this.refreshImageSize();
        });
    }

    show() {
        this.app.refreshCoordinateUI();
        this.formatChanged();
        this.elements.exportModal.classList.add('visible');
    }

    hide() { this.elements.exportModal.classList.remove('visible'); }

    get format() {
        return this.elements.exportModal.querySelector('input[name="exportFormat"]:checked').value;
    }

    formatChanged() {
        const isImage = this.format.startsWith('image');
        this.elements.imageExportSettings.hidden = !isImage;
        this.elements.resizePow2.checked = this.powerOf2[this.format] ?? ExportImageOptions.defaultPowerOf2(this.format);
        this.refreshImageSize();
    }

    refreshImageSize() {
        const { mapWidth, mapHeight, mapImage } = this.app.core;
        this.elements.imageExportSize.textContent = mapImage
            ? ExportImageOptions.describeSize(mapWidth, mapHeight, this.elements.resizePow2.checked)
            : '';
    }

    refreshCalibrationWarning() {
        this.elements.exportUncalibrated.hidden = this.isCalibrated();
    }

    isCalibrated() {
        return !!this.app.tabManager.getActiveTab()?.calibrated;
    }

    /** Put the scale and origin fields into effect. @returns {boolean} false when they are not valid */
    applyCoordinateInputs() {
        const { mapScale, originX, originZ } = this.elements;
        const { coordinateSystem, tabManager } = this.app;
        try {
            const before = JSON.stringify(coordinateSystem.getSettings());
            const settings = coordinateSystem.setSettings({
                scale: parseFloat(mapScale.value),
                originX: parseFloat(originX.value),
                originZ: parseFloat(originZ.value)
            });
            const tab = tabManager.getActiveTab();
            if (tab && before !== JSON.stringify(settings)) {
                tab.calibrated = true;
                this.app.calibrationService.saveCalibration(settings);
                tabManager.markActiveTabDirty();
                this.refreshCalibrationWarning();
            }
            return true;
        } catch (err) {
            this.app.notificationService?.showAlert(err.message, { title: 'Coordinate Error', tone: 'danger' });
            this.app.refreshCoordinateUI();
            return false;
        }
    }

    /**
     * Ask before world coordinates are written from a map nobody has calibrated.
     * @returns {Promise<boolean>} true to go on
     */
    async confirmCoordinates() {
        const { notificationService, core } = this.app;
        if (!core.mapImage) {
            await notificationService.showAlert('Open the map first. Coordinates cannot be worked out without it.', { title: 'No Map Open' });
            return false;
        }
        if (this.isCalibrated()) return true;
        return notificationService.showConfirm(
            'This map is not calibrated, so ARMOZE treats 1 pixel as 1 metre. Positions and sizes will be wrong in game unless that is true for this map. Go back and choose Calibrate Coordinate System to set the terrain size.',
            { title: 'Map Not Calibrated', confirmLabel: 'Export Anyway', cancelLabel: 'Go Back', tone: 'danger' }
        );
    }

    async export() {
        if (!this.applyCoordinateInputs()) return;
        const { format } = this;
        const { exportHandler } = this.app;
        if (exportHandler.isEmpty(format)) return;
        if (ExportHandler.usesWorldCoordinates(format) && !await this.confirmCoordinates()) return;
        exportHandler.export(format, ExportHandler.readSettings(this.app));
        this.hide();
    }
}

window.ExportDialogUI = ExportDialogUI;
