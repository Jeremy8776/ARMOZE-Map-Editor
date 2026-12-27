/**
 * Terrain Service
 *
 * Owns the height map of each open tab, where it lies on the map image, and
 * how it is shown.
 *
 * Placement: an ASC file has world coordinates. They are used when the map is
 * calibrated and the file overlaps it. Otherwise the height map is taken to
 * cover the whole image, which is how the World Editor exports a terrain.
 */
class TerrainService {
    static STORAGE_KEY = 'mapOverlay_terrain_settings';
    static DEFAULTS = Object.freeze({
        contours: true, interval: 0, shading: 'none', strength: 50, eye: 1.7, target: 1.7
    });

    constructor(app, store = new TerrainStore()) {
        this.app = app;
        this.store = store;
        this.settings = this.loadSettings();
    }

    static normalizeSettings(value) {
        const settings = value && typeof value === 'object' ? value : {};
        const defaults = TerrainService.DEFAULTS;
        const number = (key, low, high) => {
            const parsed = settings[key] === '' ? NaN : Number(settings[key] ?? NaN);
            return Number.isFinite(parsed) && parsed >= low && parsed <= high ? parsed : defaults[key];
        };
        return {
            contours: settings.contours !== false,
            interval: TerrainAnalysis.INTERVALS.includes(Number(settings.interval)) ? Number(settings.interval) : 0,
            shading: ['none', 'relief', 'slope'].includes(settings.shading) ? settings.shading : defaults.shading,
            strength: number('strength', 5, 100),
            eye: number('eye', 0, 500),
            target: number('target', 0, 500)
        };
    }

    loadSettings() {
        try {
            return TerrainService.normalizeSettings(JSON.parse(localStorage.getItem(TerrainService.STORAGE_KEY) || 'null'));
        } catch {
            return { ...TerrainService.DEFAULTS };
        }
    }

    changeSettings(change) {
        this.settings = TerrainService.normalizeSettings({ ...this.settings, ...change });
        try {
            localStorage.setItem(TerrainService.STORAGE_KEY, JSON.stringify(this.settings));
        } catch {
            console.warn('Failed to save terrain settings.');
        }
        this.app.requestRender();
    }

    // ==================== HEIGHT MAP PER TAB ====================

    /** {name, map} of the open tab, or null. */
    get current() {
        return this.app.tabManager?.getActiveTab()?.terrain || null;
    }

    static keyFor(tab) {
        return CalibrationService.getCalibrationKey(tab.image.width, tab.image.height, tab.sourceName);
    }

    /** A tab is on screen. Bring back the height map saved for its map, once. */
    async tabShown(tab) {
        if (tab.terrain !== undefined) return;
        tab.terrain = null;
        try {
            const saved = await this.store.load(TerrainService.keyFor(tab));
            // The user may have imported a file while this one was loading.
            if (!saved || tab.terrain) return;
            tab.terrain = saved;
            this.app.requestRender();
        } catch (error) {
            console.warn('Could not load the saved height map.', error);
        }
    }

    /** @returns {Promise<boolean>} false when it works now but could not be kept for next time */
    async setForTab(tab, terrain) {
        tab.terrain = terrain;
        this.app.requestRender();
        try {
            if (terrain) await this.store.save(TerrainService.keyFor(tab), terrain);
            else await this.store.remove(TerrainService.keyFor(tab));
            return true;
        } catch (error) {
            console.warn('Could not save the height map.', error);
            return false;
        }
    }

    // ==================== PLACE AND HEIGHT ====================

    /** Where the height map lies, in map pixels. */
    rect() {
        const { core, coordinateSystem, tabManager } = this.app;
        const whole = { x: 0, y: 0, width: core.mapWidth, height: core.mapHeight, byWorld: false };
        const world = this.current?.map.world;
        if (!world || !tabManager.getActiveTab().calibrated) return whole;
        const { x, y } = coordinateSystem.worldToMap({ x: world.x, z: world.z + world.depth });
        const width = coordinateSystem.worldLengthToMap(world.width);
        const height = coordinateSystem.worldLengthToMap(world.depth);
        const overlap = (from, size, limit) => Math.max(0, Math.min(from + size, limit) - Math.max(from, 0));
        const shared = overlap(x, width, core.mapWidth) * overlap(y, height, core.mapHeight);
        // Real-world grids carry coordinates that mean nothing on a game terrain.
        if (shared < 0.05 * Math.min(width * height, core.mapWidth * core.mapHeight)) return whole;
        return { x, y, width, height, byWorld: true };
    }

    /** Ground height in metres at a map point, or NaN where it is not known. */
    heightAt(point, rect = this.rect()) {
        const { current } = this;
        if (!current) return NaN;
        return current.map.heightAt((point.x - rect.x) / rect.width, (point.y - rect.y) / rect.height);
    }

    get interval() {
        const { map } = this.current;
        return this.settings.interval || TerrainAnalysis.autoInterval(map.min, map.max);
    }

    /** Slopes and sight lines compare heights with distances, so they need a true scale. */
    get hasScale() {
        return !TabManager.isUncalibrated(this.app.coordinateSystem.getSettings());
    }

    lineOfSight(from, to) {
        const rect = this.rect();
        const metres = this.app.coordinateSystem.getSettings().scale;
        const cell = rect.width / this.current.map.cols;
        const steps = Math.min(Math.max(Math.ceil(Utils.distance(from, to) / cell), 50), 6000);
        const { eye, target } = this.settings;
        return TerrainAnalysis.lineOfSight(from, to, {
            heightAt: point => this.heightAt(point, rect), metres, eye, target, steps
        });
    }
}

window.TerrainService = TerrainService;
