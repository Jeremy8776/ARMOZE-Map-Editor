/**
 * World Zones UI
 *
 * The "Read Zones from Workbench" button. The reader plugin writes a file in
 * the Workbench profile folder, the main process hands it over, and
 * WorldZoneReader works out what it changes. Nothing on the map changes until
 * the user agrees, and it is one undo step.
 */
class WorldZonesUI {
    constructor(app, api = window.electronAPI) {
        this.app = app;
        this.api = api;
        this.busy = false;
    }

    init() {
        const button = document.getElementById('btnReadWorkbench');
        if (!button || !this.api?.readWorldZones) return; // plain browser: no disk access
        button.hidden = false;
        button.addEventListener('click', () => this.read());
    }

    get notifications() { return this.app.notificationService; }

    async read() {
        if (this.busy) return;
        this.busy = true;
        try {
            if (!this.app.core.mapImage) {
                this.notifications.showToast('Open the map first, then read zones from Workbench.', 'error');
                return;
            }
            const result = await this.api.readWorldZones();
            if (!result.ok) throw new Error(result.error);
            if (!result.text) await this.offerPlugin();
            else await this.review(WorldZoneReader.parse(result.text), new Date(result.modified));
        } catch (error) {
            await this.notifications.showAlert(error?.message || 'Could not read the zones.', { title: 'Read Failed', tone: 'danger' });
        } finally {
            this.busy = false;
        }
    }

    /** Nothing has been read yet, so help the user get the plugin into their mod. */
    async offerPlugin() {
        const send = await this.notifications.showConfirm(
            'Nothing has been read in Workbench yet. ARMOZE can put a small plugin in your mod. Then open your world in Workbench, run Plugins > ARMOZE: Read Zones, and press this button again. If you have already sent zones to this mod, the plugin is there.',
            { title: 'Read Zones from Workbench', confirmLabel: 'Send Plugin to Mod', cancelLabel: 'Close' }
        );
        if (send) await this.app.modExportUI.sendReader();
    }

    async review(file, modified) {
        if (!await this.ensureCalibrated(file)) return;
        const { app } = this;
        const tab = app.tabManager.getActiveTab();
        const plan = WorldZoneReader.plan(
            file, app.zoneManager.getZones(), app.coordinateSystem, ExportHandler.readSettings(app).mapName
        );
        const source = `${file.world || 'Your world'}, read in Workbench ${WorldZonesUI.describeTime(modified)}.`;
        const summary = WorldZonesUI.describePlan(plan);
        if (!plan.updates.length && !plan.additions.length) {
            await this.notifications.showAlert(`${source} ${summary}`, { title: 'Nothing to Change' });
            return;
        }
        const ok = await this.notifications.showConfirm(`${source} ${summary}`, {
            title: 'Update the Map?', confirmLabel: 'Update Map', cancelLabel: 'Cancel'
        });
        // The plan belongs to the map that was open when it was made.
        if (ok && app.tabManager.getActiveTab() === tab) this.apply(plan);
    }

    /** World metres cannot be placed on a map without a scale. */
    async ensureCalibrated(file) {
        const { app } = this;
        const tab = app.tabManager.getActiveTab();
        if (tab?.calibrated) return true;
        const { mapWidth, mapHeight } = app.core;
        const settings = WorldZoneReader.terrainCalibration(file.terrain, mapWidth, mapHeight);
        if (!settings) {
            await this.notifications.showAlert(
                'This map is not calibrated, and it does not have the same proportions as the terrain in Workbench. Calibrate the map first, then read the zones again.',
                { title: 'Map Not Calibrated', tone: 'danger' }
            );
            return false;
        }
        const [[minX, minZ], [maxX, maxZ]] = file.terrain;
        const ok = await this.notifications.showConfirm(
            `This map is not calibrated. The terrain in Workbench is ${Math.round(maxX - minX)} × ${Math.round(maxZ - minZ)} m. If this image shows the whole terrain, ARMOZE can use that size.`,
            { title: 'Use the Terrain Size?', confirmLabel: 'Use This Size', cancelLabel: 'Cancel' }
        );
        if (!ok) return false;
        app.coordinateSystem.setSettings(settings);
        app.calibrationService.saveCalibration(settings);
        tab.calibrated = true;
        app.tabManager.markActiveTabDirty();
        app.refreshCoordinateUI();
        return true;
    }

    apply(plan) {
        const { zoneManager, layerOrderService } = this.app;
        const updated = new Map(plan.updates.map(zone => [zone.id, zone]));
        zoneManager.zones = zoneManager.zones.map(zone => updated.get(zone.id) || zone);
        for (const { shape, ...fields } of plan.additions) {
            const zone = zoneManager.buildZone(shape, fields);
            zoneManager.zones.push(zone);
            layerOrderService.placeLayerOnTop('zone', zone.id, { render: false });
        }
        zoneManager.selectZone(null);
        zoneManager.saveToStorage();
        this.app.commitEdit();
        this.app.zoneListUI.updateZoneList();
        this.app.updateUI();
        this.app.requestRender();
        this.notifications.showToast(`Map updated: ${plan.updates.length} changed, ${plan.additions.length} added.`, 'success');
    }

    static describeTime(date) {
        return date.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    static describePlan({ updates, additions, unchanged, otherMap, notInWorld }) {
        const count = (number, one, many) => (number ? `${number} ${number === 1 ? one : many}` : '');
        const changes = [
            count(updates.length, 'zone changed', 'zones changed'),
            count(additions.length, 'zone is new here', 'zones are new here'),
            count(unchanged, 'zone is the same', 'zones are the same')
        ].filter(Boolean).join(', ') || 'No triggers or ARMOZE shapes were found';
        const notes = [
            count(notInWorld, 'zone on this map is not in that world and stays as it is.', 'zones on this map are not in that world and stay as they are.'),
            count(otherMap, 'zone belongs to another ARMOZE map and is left out.', 'zones belong to another ARMOZE map and are left out.')
        ].filter(Boolean);
        return [`${changes}.`, ...notes].join(' ');
    }
}

window.WorldZonesUI = WorldZonesUI;
