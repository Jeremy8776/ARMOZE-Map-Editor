/**
 * Terrain UI
 *
 * The Terrain window: import a height map, choose what is drawn, and set the
 * heights for line of sight.
 */
class TerrainUI {
    constructor(app) {
        this.app = app;
        this.busy = false;
    }

    init() {
        const ids = {
            modal: 'terrainModal', status: 'terrainStatus', input: 'terrainInput', remove: 'btnRemoveTerrain', contours: 'terrainContours',
            interval: 'terrainInterval', shading: 'terrainShading', slopes: 'terrainSlopes', strength: 'terrainStrength',
            eye: 'terrainEye', target: 'terrainTarget', heightReadout: 'heightReadout'
        };
        for (const [key, id] of Object.entries(ids)) this[key] = document.getElementById(id);
        this.interval.innerHTML = ['<option value="0">Automatic</option>',
            ...TerrainAnalysis.INTERVALS.map(step => `<option value="${step}">${step} m</option>`)].join('');
        this.slopes.innerHTML = TerrainAnalysis.SLOPES
            .map(({ from, color }) => `<span><i style="background: rgb(${color.join(',')})"></i>${from}° or more</span>`).join('');

        const click = (id, task) => document.getElementById(id).addEventListener('click', task);
        click('btnOpenTerrain', () => this.show());
        click('btnSight', () => this.startSight());
        click('btnCloseTerrain', () => this.hide());
        click('btnDoneTerrain', () => this.hide());
        click('btnImportTerrain', () => this.input.click());
        this.remove.addEventListener('click', () => this.removeMap());
        this.modal.addEventListener('click', event => { if (event.target === this.modal) this.hide(); });
        this.input.addEventListener('change', () => {
            const [file] = this.input.files;
            if (file) this.importFile(file);
            this.input.value = '';
        });
        this.contours.addEventListener('change', () => this.change({ contours: this.contours.checked }));
        for (const key of ['interval', 'shading', 'eye', 'target']) {
            this[key].addEventListener('change', () => this.change({ [key]: this[key].value }));
        }
        this.strength.addEventListener('input', () => this.app.terrain.changeSettings({ strength: this.strength.value }));
    }

    change(change) {
        this.app.terrain.changeSettings(change);
        this.refresh();
    }

    get notifications() { return this.app.notificationService; }

    show() {
        if (!this.app.core.mapImage) {
            this.notifications.showToast('Open a map first.', 'error');
            return;
        }
        this.refresh();
        this.modal.classList.add('visible');
    }

    hide() { this.modal.classList.remove('visible'); }

    refresh() {
        const { settings, current, hasScale } = this.app.terrain;
        this.contours.checked = settings.contours;
        for (const key of ['interval', 'shading', 'strength', 'eye', 'target']) {
            const value = String(settings[key]);
            if (this[key].value !== value) this[key].value = value;
        }
        this.slopes.hidden = settings.shading !== 'slope';
        this.remove.disabled = !current;
        this.status.textContent = TerrainUI.describe(current, this.app.terrain.rect(), hasScale);
    }

    static describe(current, rect, hasScale) {
        if (!current) return 'No height map for this map yet.';
        const { name, map } = current;
        return [
            `${name}: ${map.cols} × ${map.rows} heights, from ${Math.round(map.min)} to ${Math.round(map.max)} m.`,
            rect.byWorld ? 'Placed by its world coordinates.' : 'It covers the whole map image.',
            hasScale ? '' : 'Calibrate the map to use shading and line of sight.'
        ].filter(Boolean).join(' ');
    }

    async importFile(file) {
        const { app } = this;
        const tab = app.tabManager.getActiveTab();
        if (this.busy) return;
        if (!tab || !app.core.mapImage) {
            this.notifications.showToast('Open the map first, then import its height map.', 'error');
            return;
        }
        this.busy = true;
        try {
            this.notifications.showToast('Reading the height map…', 'info');
            let { map, relative } = await HeightMap.parse(file.name, await file.arrayBuffer());
            if (relative) map = await this.askRange(map);
            if (!map) return;
            if (!tab.calibrated && app.tabManager.getActiveTab() === tab) await this.offerCalibration(map);
            const kept = await app.terrain.setForTab(tab, { name: file.name, map });
            this.notifications.showToast(kept
                ? 'Height map added. It comes back when you open this map again.'
                : 'Height map added, but it could not be saved. Import it again next time.', kept ? 'success' : 'error', 4000);
        } catch (error) {
            await this.notifications.showAlert(error?.message || 'Could not read the height map.', { title: 'Import Failed', tone: 'danger' });
        } finally {
            this.busy = false;
            this.refresh();
        }
    }

    /** Ground height under the pointer, in the top bar. */
    showHeight(point) {
        const height = this.app.terrain.heightAt(point);
        this.heightReadout.hidden = !this.app.terrain.current;
        this.heightReadout.lastElementChild.textContent = Number.isFinite(height) ? `${Math.round(height)} m` : '-';
    }

    /** Start the sight tool, or say what is missing first. */
    startSight() {
        const { terrain, core, toolManager, toolbarUI } = this.app;
        if (!core.mapImage || !terrain.current) {
            this.notifications.showToast('Import a height map first. Press H for the Terrain window.', 'error');
        } else if (!terrain.hasScale) {
            this.notifications.showToast('Calibrate the map first. Line of sight needs its real size.', 'error');
        } else {
            toolManager.setTool('sight');
            toolbarUI.setActiveTool('sight');
        }
    }

    checkSight(from, to) {
        const { terrain } = this.app;
        return terrain.current && terrain.hasScale ? terrain.lineOfSight(from, to) : null;
    }

    /** A PNG has no metres in it. @returns {Promise<HeightMap|null>} null when cancelled */
    async askRange(map) {
        const text = await this.notifications.showPrompt(
            'A PNG has no real heights in it. Type the lowest and highest point of the terrain in metres, for example -20, 375.',
            { title: 'Height Range', placeholder: '-20, 375', confirmLabel: 'Import' }
        );
        if (!text) return null;
        const range = TerrainUI.parseRange(text);
        if (!range) throw new Error('Type two numbers with the lowest first, for example -20, 375.');
        return map.withRange(...range);
    }

    static parseRange(text) {
        const match = /^\s*(-?\d+(?:\.\d+)?)\s*(?:,|;|\s|to)\s*(-?\d+(?:\.\d+)?)\s*(?:m)?\s*$/i.exec(text);
        const range = match && [Number(match[1]), Number(match[2])];
        return range && range[0] < range[1] ? range : null;
    }

    /** An ASC file knows how large the terrain is. */
    async offerCalibration({ world }) {
        const { app } = this;
        if (!world) return;
        const { mapWidth, mapHeight } = app.core;
        const corners = [[world.x, world.z], [world.x + world.width, world.z + world.depth]];
        const settings = WorldZoneReader.terrainCalibration(corners, mapWidth, mapHeight);
        if (!settings) return;
        const ok = await this.notifications.showConfirm(
            `This map is not calibrated. The height map covers ${Math.round(world.width)} × ${Math.round(world.depth)} m. If this image shows the same area, ARMOZE can use that size.`,
            { title: 'Use the Terrain Size?', confirmLabel: 'Use This Size', cancelLabel: 'Not Now' }
        );
        if (ok) app.calibrationService.adopt(settings);
    }

    async removeMap() {
        const tab = this.app.tabManager.getActiveTab();
        const ok = await this.notifications.showConfirm('Remove the height map from this map? The file on your disk is not changed.', {
            title: 'Remove Height Map?', confirmLabel: 'Remove', tone: 'danger'
        });
        if (!ok || !tab) return;
        await this.app.terrain.setForTab(tab, null);
        this.refresh();
    }
}

window.TerrainUI = TerrainUI;
