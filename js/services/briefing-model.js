/**
 * Briefing Model
 *
 * A briefing is a title and a list of slides. A slide remembers which layers
 * it shows and which part of the map, so a phase is made by setting up the map
 * and adding a slide. The layers themselves are not copied: moving a zone
 * moves it on every slide.
 *
 * Pure data and rules. Everything read from a file goes through `clean`.
 */
const BriefingModel = {
    MAX_SLIDES: 40,

    empty() {
        return { title: '', slides: [] };
    },

    /** @returns {Object|undefined} undefined when there is nothing worth keeping */
    clean(value) {
        if (!value || typeof value !== 'object') return undefined;
        const slides = (Array.isArray(value.slides) ? value.slides : [])
            .filter(slide => slide && typeof slide === 'object')
            .slice(0, this.MAX_SLIDES)
            .map(slide => ({
                title: ProjectSanitizer.text(slide.title, '').slice(0, 120),
                notes: this.cleanNotes(slide.notes),
                layers: (Array.isArray(slide.layers) ? slide.layers : [])
                    .filter(id => typeof id === 'string' && ProjectSanitizer.ID_PATTERN.test(id)).slice(0, 5000),
                view: this.cleanView(slide.view)
            }));
        const title = ProjectSanitizer.text(value.title, '').slice(0, 120);
        return title || slides.length ? { title, slides } : undefined;
    },

    cleanNotes(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').slice(0, 4000);
    },

    /** Part of the map in map pixels, or null for the whole map. */
    cleanView(view) {
        const values = view && typeof view === 'object' ? [view.x, view.y, view.width, view.height] : [];
        if (values.length !== 4 || !values.every(Number.isFinite) || view.width < 1 || view.height < 1) return null;
        return { x: view.x, y: view.y, width: view.width, height: view.height };
    },

    /** Slide from what is on screen now: the visible layers and the visible part of the map. */
    capture(layers, core, title) {
        return { title, notes: '', layers: this.visibleIds(layers), view: this.visibleView(core) };
    },

    visibleIds(layers) {
        return layers.filter(({ item }) => item.visible !== false).map(({ id }) => id);
    },

    visibleView(core) {
        const from = core.screenToMap(0, 0);
        const to = core.screenToMap(core.canvas.width, core.canvas.height);
        const left = Math.max(from.x, 0);
        const top = Math.max(from.y, 0);
        const view = { x: left, y: top, width: Math.min(to.x, core.mapWidth) - left, height: Math.min(to.y, core.mapHeight) - top };
        const isWhole = view.width >= core.mapWidth * 0.98 && view.height >= core.mapHeight * 0.98;
        return isWhole ? null : this.cleanView(view);
    },

    /** One slide for each layer group, in the order of the layer list. Layers without a group are on all of them. */
    fromGroups(layers) {
        const visible = layers.filter(({ item }) => item.visible !== false);
        const names = [...new Set(visible.map(({ item }) => item.group).filter(Boolean))];
        return names.map(name => ({
            title: name,
            notes: '',
            layers: visible.filter(({ item }) => !item.group || item.group === name).map(({ id }) => id),
            view: null
        }));
    }
};

window.BriefingModel = BriefingModel;
