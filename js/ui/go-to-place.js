/**
 * Go To Place
 *
 * Asks for a grid reference or world coordinates and centres the map there.
 * The mark stays until the next click on the map or a few seconds pass.
 */
class GoToPlace {
    static get MARK_TIME() { return 6000; }

    constructor(app) {
        this.app = app;
        this.timer = null;
    }

    init() {
        const button = document.getElementById('coordsDisplay');
        button?.addEventListener('click', () => this.ask());
        this.app.elements.canvas.addEventListener('mousedown', () => this.clearMark());
    }

    async ask() {
        const { app } = this;
        if (!app.core.mapImage) return;
        if (TabManager.isUncalibrated(app.coordinateSystem.getSettings())) {
            app.notificationService.showToast('Calibrate the map first. Grid references need its real size.', 'error');
            return;
        }
        const text = await app.notificationService.showPrompt('Grid reference (048 062) or world X, Z in metres (4850, 6210).', {
            title: 'Go to Place', placeholder: '048 062', confirmLabel: 'Go'
        });
        if (text) this.go(text);
    }

    /** @returns {boolean} false when the text is not a place on this map */
    go(text) {
        const { core, coordinateSystem, notificationService } = this.app;
        const place = MapMeasure.parsePlace(text);
        if (!place) {
            notificationService.showToast('That is not a grid reference. Use the same number of digits twice, for example 048 062.', 'error');
            return false;
        }
        const point = coordinateSystem.worldToMap(place);
        const half = coordinateSystem.worldLengthToMap(place.size) / 2;
        if (point.x + half < 0 || point.y + half < 0 || point.x - half > core.mapWidth || point.y - half > core.mapHeight) {
            notificationService.showToast('That place is outside this map.', 'error');
            return false;
        }
        core.centerOn(point, Math.max(core.zoom, 1));
        this.app.measureRenderer.mark = {
            ...point, size: half * 2,
            label: place.size ? `Grid ${text.trim()}` : `X ${Math.round(place.x)}  Z ${Math.round(place.z)}`
        };
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.clearMark(), GoToPlace.MARK_TIME);
        return true;
    }

    clearMark() {
        clearTimeout(this.timer);
        const { measureRenderer } = this.app;
        if (!measureRenderer.mark) return;
        measureRenderer.mark = null;
        this.app.requestRender();
    }
}

window.GoToPlace = GoToPlace;
