/**
 * Project Manager Module
 * Handles saving and loading project files
 */
class ProjectManager {
    constructor(app) {
        this.app = app;
    }

    normalizeProjectData(projectData) {
        if (!Array.isArray(projectData?.zones)) return null;
        return {
            zones: ProjectSanitizer.zones(projectData.zones),
            overlays: ProjectSanitizer.overlays(projectData.overlays),
            coordinateSystem: ProjectSanitizer.coordinateSystem(projectData.coordinateSystem),
            calibrated: projectData.calibrated === true,
            briefing: BriefingModel.clean(projectData.briefing)
        };
    }

    /**
     * Save the current project to a JSON file
     */
    async saveProject() {
        const zones = this.app.zoneManager.getZones();
        const overlays = this.app.imageOverlayManager.serializeOverlays();
        const briefing = BriefingModel.clean(this.app.tabManager?.getActiveTab()?.briefing);
        if (zones.length === 0 && overlays.length === 0 && !briefing) {
            this.app.notificationService?.showAlert('No zones, branding images or briefing slides to save.', { title: 'Nothing to Save' });
            return;
        }

        const projectData = {
            version: "1.3.2",
            created: new Date().toISOString(),
            zones: zones,
            overlays: overlays,
            coordinateSystem: this.app.coordinateSystem.getSettings(),
            calibrated: !!this.app.tabManager?.isCalibrated(),
            briefing
        };

        const json = JSON.stringify(projectData, null, 2);
        const tab = this.app.tabManager?.getActiveTab();
        if (!window.electronAPI?.saveProjectFile) {
            Utils.downloadFile(json, 'map_project.json', 'application/json');
            this.app.tabManager?.markActiveTabClean();
            return;
        }

        try {
            const { saved } = await window.electronAPI.saveProjectFile(json);
            // Only a file on disk clears the marker, and only if the user has
            // not moved to another tab in the meantime.
            if (!saved) return;
            if (tab && this.app.tabManager.getActiveTab() === tab) this.app.tabManager.markActiveTabClean();
            this.app.notificationService?.showToast('Project saved.', 'success');
        } catch (error) {
            console.error('Error saving project:', error);
            this.app.notificationService?.showAlert(
                `The project was not saved: ${error.message}`,
                { title: 'Save Failed', tone: 'danger' }
            );
        }
    }

    /**
     * Handle loading a project file
     * @param {Event} e - File input change event
     */
    handleProjectLoad(e) {
        const file = e.target.files[0];
        // Reset input value so the same file can be selected again after an async flow.
        e.target.value = '';
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (event) => {
            let projectData;
            try {
                projectData = JSON.parse(event.target.result);
            } catch (err) {
                console.error('Error loading project:', err);
                this.app.notificationService?.showAlert('Error parsing project file.', { title: 'Load Failed', tone: 'danger' });
                return;
            }

            const normalizedProject = this.normalizeProjectData(projectData);
            if (!normalizedProject) {
                this.app.notificationService?.showAlert('Invalid project file format.', { title: 'Load Failed', tone: 'danger' });
                return;
            }

            const hasExistingState = this.app.zoneManager.getZones().length > 0 || this.app.imageOverlayManager.hasOverlays()
                || !!BriefingModel.clean(this.app.tabManager.getActiveTab()?.briefing);
            if (hasExistingState) {
                const ok = await this.app.notificationService?.showConfirm(
                    'Loading a project will replace all current zones, branding images and briefing slides. Continue?',
                    { title: 'Replace Current Project?', confirmLabel: 'Replace', tone: 'danger' }
                );
                if (!ok) return;
            }

            const tab = this.app.tabManager.getActiveTab();
            this.app.zoneManager.zones = normalizedProject.zones;
            if (normalizedProject.coordinateSystem) {
                this.app.coordinateSystem.setSettings(normalizedProject.coordinateSystem);
                if (tab) tab.calibrated = normalizedProject.calibrated || !TabManager.isUncalibrated(normalizedProject.coordinateSystem);
            }
            // With no map open yet, the next map picks this project up.
            if (!tab) this.app.sessionRecovery.noteProjectLoaded(normalizedProject);
            else tab.briefing = normalizedProject.briefing;
            this.app.imageOverlayManager.setOverlays(normalizedProject.overlays, { persist: true, keepSelection: false });
            this.app.layerOrderService?.ensureLayerOrders({ persist: true });
            this.app.zoneManager.saveToStorage();
            this.app.zoneManager.selectZone(null);
            this.app.imageOverlayManager.selectOverlay(null, { render: false });
            this.app.commitEdit();
            this.app.tabManager.markActiveTabClean();
            this.app.zoneListUI.updateZoneList();
            this.app.core.requestRender();
            this.app.updateUI();
        };
        reader.readAsText(file);
    }
}

// Export for use in other modules
window.ProjectManager = ProjectManager;
