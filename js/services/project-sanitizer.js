/**
 * Project Sanitizer
 *
 * The one gate for zone and overlay data that did not come from the editor:
 * project files, and the autosave (which can hold data from an older, unsafe
 * project load).
 *
 * Invariants on the way out:
 * - ids are unique and safe to place in HTML attributes and CSS selectors;
 * - colours are #rrggbb;
 * - geometry is finite, or the item is dropped, so drawing cannot throw;
 * - images are embedded data URLs, so opening a project never makes a
 *   network or file-share request.
 */
const ProjectSanitizer = {
    ID_PATTERN: /^[A-Za-z0-9_-]{1,80}$/,
    GEOMETRY: {
        circle: ['cx', 'cy', 'radius'],
        rectangle: ['x', 'y', 'width', 'height'],
        line: ['x1', 'y1', 'x2', 'y2'],
        marker: ['cx', 'cy']
    },
    OPTIONAL_NUMBERS: [
        'x', 'y', 'width', 'height', 'cx', 'cy', 'radius', 'x1', 'y1', 'x2', 'y2',
        'opacity', 'fillOpacity', 'borderOpacity', 'borderWidth', 'patternThickness',
        'patternDensity', 'patternAngle', 'labelOpacity', 'labelBgOpacity', 'labelFontSize',
        'labelOffsetX', 'labelOffsetY', 'labelRotation', 'layerOrder', 'rotation',
        'naturalWidth', 'naturalHeight', 'renderVersion'
    ],
    OPTIONAL_TEXT: [
        'style', 'fillPattern', 'borderLabelMode', 'patternLabelMode', 'labelSize', 'labelFontFamily'
    ],

    text(value, fallback) {
        if (typeof value !== 'string') return fallback;
        // Control characters could break out of a comment line in exported scripts.
        return value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').slice(0, 500);
    },

    color(value, fallback) {
        if (typeof value !== 'string') return fallback;
        if (/^#[0-9a-f]{6}$/i.test(value)) return value;
        const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
        return short ? `#${short.slice(1).map(char => char + char).join('')}` : fallback;
    },

    id(value, usedIds, prefix) {
        const usable = typeof value === 'string' && this.ID_PATTERN.test(value) && !usedIds.has(value);
        const id = usable ? value : Utils.generateId(prefix);
        usedIds.add(id);
        return id;
    },

    /** Drop optional fields of the wrong type so the editor's defaults apply. */
    dropBadFields(item) {
        const clean = { ...item };
        this.OPTIONAL_NUMBERS.forEach(key => {
            if (key in clean && !Number.isFinite(clean[key])) delete clean[key];
        });
        this.OPTIONAL_TEXT.forEach(key => {
            if (key in clean && typeof clean[key] !== 'string') delete clean[key];
        });
        return clean;
    },

    points(value) {
        if (!Array.isArray(value)) return undefined;
        return value
            .filter(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))
            .map(point => ({ x: point.x, y: point.y }));
    },

    zone(zone, usedIds = new Set()) {
        if (!zone || typeof zone !== 'object' || typeof zone.shape !== 'string') return null;

        const points = this.points(zone.points);
        const required = Object.hasOwn(this.GEOMETRY, zone.shape) ? this.GEOMETRY[zone.shape] : null;
        if (required ? !required.every(key => Number.isFinite(zone[key])) : !points?.length) return null;
        if (zone.shape === 'circle' && zone.radius < 0) return null;
        const isPath = zone.shape === 'polyline';
        if (isPath && points.length < 2) return null;

        const name = this.text(zone.name, 'Zone');
        return {
            ...this.dropBadFields(zone),
            shape: required || isPath ? zone.shape : 'polygon',
            id: this.id(zone.id, usedIds, 'zone'),
            name,
            profileId: typeof zone.profileId === 'string' && this.ID_PATTERN.test(zone.profileId) ? zone.profileId : 'custom',
            color: this.color(zone.color, '#00ff88'),
            labelText: this.text(zone.labelText, name),
            labelColor: this.color(zone.labelColor, '#ffffff'),
            labelBgColor: this.color(zone.labelBgColor, '#000000'),
            visible: zone.visible !== false,
            showLabel: zone.showLabel !== false,
            ...this.workbenchFields(zone),
            ...MarkerCatalog.fields(zone),
            ...this.layerFields(zone),
            points
        };
    },

    /** Which Workbench entity this zone belongs to. These end up inside a script. */
    workbenchFields(zone) {
        const key = typeof zone.workbenchKey === 'string' && /^[0-9a-f]{8}$/.test(zone.workbenchKey) ? zone.workbenchKey : undefined;
        const link = zone.workbenchLink;
        const usable = link && ['trigger', 'shape', 'reference'].includes(link.kind) && typeof link.name === 'string';
        return {
            workbenchKey: key,
            workbenchLink: usable ? { name: this.text(link.name, ''), kind: link.kind } : undefined
        };
    },

    /** Lock and group, the same for zones and overlays. */
    layerFields(item) {
        return {
            locked: item.locked === true || undefined,
            group: this.text(item.group, '').trim().slice(0, 60) || undefined
        };
    },

    overlay(overlay, usedIds = new Set()) {
        if (!overlay || typeof overlay !== 'object') return null;
        const name = this.text(overlay.name, 'overlay');
        return {
            ...this.dropBadFields(overlay),
            id: this.id(overlay.id, usedIds, 'overlay'),
            name,
            sourceName: this.text(overlay.sourceName, name),
            sourceType: overlay.sourceType === 'svg' ? 'svg' : 'raster',
            src: typeof overlay.src === 'string' && /^data:image\//i.test(overlay.src) ? overlay.src : '',
            svgMarkupOriginal: typeof overlay.svgMarkupOriginal === 'string' ? overlay.svgMarkupOriginal : '',
            tintColor: this.color(overlay.tintColor, '#ffffff'),
            tintMode: ['vector', 'flat', 'pixel'].includes(overlay.tintMode) ? overlay.tintMode : 'pixel',
            ...this.layerFields(overlay)
        };
    },

    list(items, sanitize) {
        const usedIds = new Set();
        return (Array.isArray(items) ? items : [])
            .map(item => sanitize.call(this, item, usedIds))
            .filter(Boolean);
    },

    zones(items) { return this.list(items, this.zone); },
    overlays(items) { return this.list(items, this.overlay); },

    /** A usable coordinate system, or null when any value is missing or invalid. */
    coordinateSystem(value) {
        const { scale, originX, originZ } = value && typeof value === 'object' ? value : {};
        if (!Number.isFinite(scale) || scale <= 0) return null;
        return {
            scale,
            originX: Number.isFinite(originX) ? originX : 0,
            originZ: Number.isFinite(originZ) ? originZ : 0
        };
    }
};

window.ProjectSanitizer = ProjectSanitizer;
