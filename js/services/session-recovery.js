/**
 * Session Recovery
 *
 * Keeps work that exists while no map tab is open: a project loaded before its
 * map, or the autosave from the last session. Without this, opening a map
 * creates an empty tab over the top and that work is gone.
 *
 * Invariants:
 * - A project the user just loaded always goes onto the next map they open.
 * - Autosaved work goes onto a map by itself only when it is the same map.
 *   Otherwise the user is asked, because the zones may belong elsewhere.
 * - Work the user turns down is held until the app closes, and still returns
 *   if they open its own map.
 */
class SessionRecovery {
    constructor(app) {
        this.app = app;
        this.metaKey = 'mapOverlay_session';
        this.meta = this.readMeta();
        this.projectSettings = undefined;
        this.held = null;
    }

    readMeta() {
        try {
            const meta = JSON.parse(localStorage.getItem(this.metaKey) || 'null');
            return meta && typeof meta === 'object' ? meta : null;
        } catch {
            return null;
        }
    }

    /** Note which map the autosaved zones belong to. */
    recordActiveMap() {
        const tab = this.app.tabManager?.getActiveTab();
        if (!tab) return;
        const meta = {
            mapKey: CalibrationService.getCalibrationKey(tab.image.width, tab.image.height, tab.sourceName),
            mapName: tab.name,
            dirty: !!tab.dirty,
            coordinateSystem: this.app.coordinateSystem.getSettings(),
            briefing: BriefingModel.clean(tab.briefing)
        };
        try {
            localStorage.setItem(this.metaKey, JSON.stringify(meta));
        } catch {
            console.warn('Failed to save session details to local storage');
        }
    }

    /** A project was loaded with no map open. */
    noteProjectLoaded(coordinateSystem, briefing) {
        this.projectSettings = coordinateSystem;
        this.projectBriefing = briefing;
        // The autosave now holds this project, not the last session's map.
        this.meta = null;
        localStorage.removeItem(this.metaKey);
    }

    /** Work in the editor that no tab owns, or null. Call before creating a tab. */
    takeUnownedWork() {
        if (this.app.tabManager.getTabs().length > 0) return this.held;

        const zones = this.app.zoneManager.getZones();
        const overlays = this.app.imageOverlayManager.serializeOverlays();
        if (!zones.length && !overlays.length) return this.held;

        const isProject = this.projectSettings !== undefined;
        const work = {
            zones: Utils.deepClone(zones),
            overlays: Utils.deepClone(overlays),
            isProject,
            mapKey: isProject ? null : this.meta?.mapKey,
            mapName: isProject ? null : this.meta?.mapName,
            briefing: isProject ? this.projectBriefing : BriefingModel.clean(this.meta?.briefing),
            dirty: isProject ? false : this.meta?.dirty !== false,
            coordinateSystem: ProjectSanitizer.coordinateSystem(
                isProject ? this.projectSettings : this.meta?.coordinateSystem
            )
        };
        this.projectSettings = undefined;
        return work;
    }

    /** Create the tab for a newly opened map, bringing unowned work with it. */
    async openMap(filename, image) {
        const work = this.takeUnownedWork();
        const mapKey = CalibrationService.getCalibrationKey(image.width, image.height, filename);
        const belongsHere = work && (work.isProject || work.mapKey === mapKey);

        if (belongsHere) {
            if (work === this.held) this.held = null;
            this.app.tabManager.createTab(filename, image, work.zones, work.overlays, work);
            if (!work.isProject) {
                this.app.notificationService?.showToast('Restored your work from the last session.', 'success');
            }
            return;
        }

        this.held = work;
        this.app.tabManager.createTab(filename, image);
        if (!work || !work.dirty || work.offered) return;
        work.offered = true;

        const tabId = this.app.tabManager.getActiveTab().id;
        const count = work.zones.length + work.overlays.length;
        const origin = work.mapName ? ` from "${work.mapName}"` : '';
        const ok = await this.app.notificationService?.showConfirm(
            `ARMOZE still has ${count} unsaved ${count === 1 ? 'layer' : 'layers'}${origin}. Add ${count === 1 ? 'it' : 'them'} to this map? If not, ARMOZE keeps the work until you close the app.`,
            { title: 'Restore Unsaved Work?', confirmLabel: 'Add to This Map', cancelLabel: 'Not on This Map' }
        );
        if (ok && this.held === work) this.addToTab(tabId, work);
    }

    addToTab(tabId, work) {
        const { tabManager, zoneManager, imageOverlayManager } = this.app;
        const index = tabManager.getTabs().findIndex(tab => tab.id === tabId);
        if (index === -1) return;
        tabManager.switchToTab(index);

        // Sanitizing the combined list gives clashing ids new values.
        zoneManager.zones = ProjectSanitizer.zones([...zoneManager.getZones(), ...work.zones]);
        imageOverlayManager.setOverlays(
            ProjectSanitizer.overlays([...imageOverlayManager.serializeOverlays(), ...work.overlays]),
            { persist: true, keepSelection: false }
        );
        zoneManager.saveToStorage();
        this.held = null;
        this.app.commitEdit();
        this.app.zoneListUI.updateZoneList();
        this.app.requestRender();
    }

    hasHeldWork() {
        return !!this.held?.dirty;
    }
}

window.SessionRecovery = SessionRecovery;
