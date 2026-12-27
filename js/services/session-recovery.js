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
    noteProjectLoaded({ coordinateSystem, calibrated, briefing }) {
        this.projectSettings = coordinateSystem;
        this.projectCalibrated = calibrated;
        this.projectBriefing = briefing;
        // The autosave now holds this project, not the last session's map.
        this.forgetSession();
    }

    /** The last map was closed, so nothing of it may come back. */
    forgetSession() {
        this.meta = null;
        localStorage.removeItem(this.metaKey);
    }

    /** Work in the editor that no tab owns, or null. Call before creating a tab. */
    takeUnownedWork() {
        if (this.app.tabManager.getTabs().length > 0) return this.held;

        const zones = this.app.zoneManager.getZones();
        const overlays = this.app.imageOverlayManager.serializeOverlays();
        const isProject = this.projectSettings !== undefined;
        const briefing = isProject ? this.projectBriefing : BriefingModel.clean(this.meta?.briefing);
        if (!zones.length && !overlays.length && !briefing) return this.held;

        const work = {
            zones: Utils.deepClone(zones),
            overlays: Utils.deepClone(overlays),
            isProject,
            mapKey: isProject ? null : this.meta?.mapKey,
            mapName: isProject ? null : this.meta?.mapName,
            briefing,
            calibrated: isProject && this.projectCalibrated,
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
        const layers = work.zones.length + work.overlays.length;
        const parts = [layers && `${layers} unsaved ${layers === 1 ? 'layer' : 'layers'}`, work.briefing && 'an unsaved briefing'].filter(Boolean);
        const them = layers + (work.briefing ? 1 : 0) === 1 ? 'it' : 'them';
        const origin = work.mapName ? ` from "${work.mapName}"` : '';
        const ok = await this.app.notificationService?.showConfirm(
            `ARMOZE still has ${parts.join(' and ')}${origin}. Add ${them} to this map? If not, ARMOZE keeps the work until you close the app.`,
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
        const zones = ProjectSanitizer.zones([...zoneManager.getZones(), ...work.zones]);
        const overlays = ProjectSanitizer.overlays([...imageOverlayManager.serializeOverlays(), ...work.overlays]);
        zoneManager.zones = zones;
        imageOverlayManager.setOverlays(overlays, { persist: true, keepSelection: false });
        this.addBriefing(tabManager.getActiveTab(), work, zones, overlays);
        zoneManager.saveToStorage();
        this.held = null;
        this.app.commitEdit();
        this.recordActiveMap();
        this.app.zoneListUI.updateZoneList();
        this.app.requestRender();
    }

    /** Add the slides after the ones on the map. They follow their layers to the new ids. */
    addBriefing(tab, work, zones, overlays) {
        if (!work.briefing) return;
        const newIds = new Map();
        for (const [added, all] of [[work.zones, zones], [work.overlays, overlays]]) {
            const last = all.slice(all.length - added.length);
            added.forEach(({ id }, index) => newIds.set(id, last[index]?.id ?? id));
        }
        const slides = work.briefing.slides.map(slide => ({ ...slide, layers: slide.layers.map(id => newIds.get(id) ?? id) }));
        const all = [...(tab.briefing?.slides || []), ...slides];
        tab.briefing = BriefingModel.clean({ title: tab.briefing?.title || work.briefing.title, slides: all });
        if (all.length > BriefingModel.MAX_SLIDES) {
            this.app.notificationService?.showToast(`A briefing has at most ${BriefingModel.MAX_SLIDES} slides. The last ${all.length - BriefingModel.MAX_SLIDES} were left out.`, 'error');
        }
    }

    hasHeldWork() {
        return !!this.held?.dirty;
    }
}

window.SessionRecovery = SessionRecovery;
