/**
 * Mission Templates
 *
 * Ready-made layouts: Conflict, capture and hold, and a shrinking play area.
 * Pure: options in, a list of {shape, fields} out. Everything it makes is a
 * normal zone or marker, so the user moves and changes it as usual.
 *
 * Sizes are metres. `build` turns them into map pixels around a centre point
 * and moves the layout to fit on the map when it can.
 */
const MissionTemplates = {
    SIDES: [
        { name: 'US', affiliation: 'friendly', color: '#0066ff', spawn: 'SpawnPoint_US', point: 'US' },
        { name: 'USSR', affiliation: 'hostile', color: '#ff0000', spawn: 'SpawnPoint_USSR', point: 'USSR' },
        { name: 'FIA', affiliation: 'neutral', color: '#00a651', spawn: 'SpawnPoint_FIA', point: 'FIA' }
    ],
    CAPTURE_POINT: 'Prefabs/Systems/Compositions/CapturePoint/CapturePoint_Neutral_metal.et',

    /** Option fields shown in the window. `size` marks those that follow the map size: a part of `span`. */
    TYPES: {
        conflict: {
            label: 'Conflict',
            description: 'Two main bases with protected spawns, and capture points between them.',
            options: {
                span: { label: 'Distance between main bases (m)', size: 1, min: 100, max: 50000 },
                points: { label: 'Capture points', value: 5, min: 1, max: 15, whole: true },
                radius: { label: 'Capture radius (m)', size: 0.05, min: 5, max: 5000 },
                safe: { label: 'Protected spawn radius (m)', size: 0.08, min: 5, max: 5000 },
                bearing: { label: 'Bearing from US to USSR (degrees)', value: 90, min: 0, max: 360 }
            }
        },
        hold: {
            label: 'Capture and Hold',
            description: 'One area to take and hold. The teams start at the same distance from it.',
            options: {
                span: { label: 'Play area width (m)', size: 1, min: 100, max: 50000 },
                teams: { label: 'Teams (2 or 3)', value: 2, min: 2, max: 3, whole: true },
                radius: { label: 'Hold area radius (m)', size: 0.1, min: 5, max: 5000 },
                safe: { label: 'Protected spawn radius (m)', size: 0.07, min: 5, max: 5000 },
                bearing: { label: 'Bearing of the first team from the area (degrees)', value: 270, min: 0, max: 360 }
            }
        },
        shrink: {
            label: 'Shrinking Play Area',
            description: 'Circles that get smaller, each one inside the last.',
            options: {
                span: { label: 'Width of the first circle (m)', size: 1, min: 100, max: 50000 },
                phases: { label: 'Phases', value: 5, min: 2, max: 12, whole: true },
                last: { label: 'Width of the last circle (m)', size: 0.05, min: 5, max: 50000 },
                drift: { label: 'Random movement of the centre (0 to 100%)', value: 0, min: 0, max: 100 }
            }
        }
    },

    /** Starting values for a map whose short side is `side` metres. */
    defaults(type, side) {
        const span = this.round(side * 0.6);
        return Object.fromEntries(Object.entries(this.TYPES[type].options)
            .map(([key, { size, value, min, max }]) => [key, value ?? Math.min(Math.max(this.round(span * size), min), max)]));
    },

    /** Two digits, so the numbers are easy to read. */
    round(value) {
        const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(value, 1))) - 1);
        return Math.round(value / step) * step;
    },

    /** @throws {Error} with a message for the user when a value cannot be used */
    check(type, values) {
        const options = {};
        for (const [key, { label, min, max, whole }] of Object.entries(this.TYPES[type].options)) {
            const value = String(values[key] ?? '').trim() === '' ? NaN : Number(values[key]);
            if (!Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
                throw new Error(`${label}: use a ${whole ? 'whole ' : ''}number from ${min} to ${max}.`);
            }
            options[key] = value;
        }
        if (type === 'shrink' && options.last >= options.span) throw new Error('The last circle must be smaller than the first.');
        return options;
    },

    /**
     * @param {Object} place - {centre, map: {width, height}, scale}: map pixels, and metres per pixel
     * @returns {{parts: Object[], fits: boolean}} parts bottom layer first; fits: all of it is on the map
     */
    build(type, values, { centre, map, scale }, random = Math.random) {
        const options = this.check(type, values);
        const parts = this[type](options, random);
        const box = this.bounds(parts);
        const shift = (middle, low, high, limit) => {
            const from = middle + low / scale;
            const to = middle + high / scale;
            if (to - from > limit) return limit / 2 - (low + high) / 2 / scale;
            return middle + Math.max(0, -from) - Math.max(0, to - limit);
        };
        const at = {
            x: shift(centre.x, box.left, box.right, map.width),
            y: shift(centre.y, box.top, box.bottom, map.height)
        };
        return {
            fits: (box.right - box.left) / scale <= map.width && (box.bottom - box.top) / scale <= map.height,
            parts: parts.map(({ shape, fields: { cx, cy, radius, ...fields } }) => ({
                shape,
                fields: { ...fields, cx: at.x + cx / scale, cy: at.y + cy / scale, ...(shape === 'circle' ? { radius: radius / scale, labelOffsetY: -radius / scale } : {}) }
            }))
        };
    },

    bounds(parts) {
        const edge = (key, sign) => Math.max(...parts.map(({ fields }) => sign * fields[key] + (fields.radius || 0)));
        return { left: -edge('cx', -1), right: edge('cx', 1), top: -edge('cy', -1), bottom: edge('cy', 1) };
    },

    // ==================== LAYOUTS (metres around 0, 0; y grows south) ====================

    /** A point at a bearing, clockwise from north. */
    polar(bearing, distance) {
        const angle = bearing * Math.PI / 180;
        return { cx: Math.sin(angle) * distance, cy: -Math.cos(angle) * distance };
    },

    /** Its label goes on the top edge, clear of the marker or the next circle in the middle. */
    area(name, place, radius, color, extra = {}) {
        return { shape: 'circle', fields: { name, labelText: name, profileId: 'custom', ...place, radius, color, fillOpacity: 0.25, ...extra } };
    },

    marker(name, place, markerType, side, prefab) {
        return { shape: 'marker', fields: {
            name, labelText: name, showLabel: false, profileId: 'custom', ...place, markerType, affiliation: side,
            color: MarkerCatalog.AFFILIATIONS[side].color, fillOpacity: 1, borderOpacity: 1, prefab
        } };
    },

    /** Protected area and spawn of one side. */
    base(side, place, radius) {
        return [
            this.area(`${side.name} Base`, place, radius, side.color, { style: 'dashed', profileId: 'safe' }),
            this.marker(`${side.name} Spawn`, place, 'spawn', side.affiliation, `Prefabs/MP/Spawning/${side.spawn}.et`)
        ];
    },

    objective(name, place, radius) {
        return [
            this.area(name, place, radius, '#ffd166'),
            this.marker(`${name} Flag`, place, 'objective', 'neutral', this.CAPTURE_POINT)
        ];
    },

    letter(index) { return String.fromCharCode(65 + index); },

    /** Points in a zigzag, so there is more than one way forward. Both sides get the same layout. */
    conflict({ span, points, radius, safe, bearing }) {
        const [us, ussr] = this.SIDES;
        const parts = [
            ...this.base(us, this.polar(bearing + 180, span / 2), safe),
            ...this.base(ussr, this.polar(bearing, span / 2), safe)
        ];
        for (let index = 0; index < points; index++) {
            const along = this.polar(bearing, span * ((index + 1) / (points + 1) - 0.5));
            const side = points === 1 ? 0 : index % 2 || -1;
            const across = this.polar(bearing + 90, side * span * 0.12);
            parts.push(...this.objective(`Point ${this.letter(index)}`, { cx: along.cx + across.cx, cy: along.cy + across.cy }, radius));
        }
        return parts;
    },

    hold({ span, teams, radius, safe, bearing }) {
        const parts = [this.area('Play Area', { cx: 0, cy: 0 }, span / 2, '#ffffff', { fillOpacity: 0.05, style: 'dashed' })];
        for (let index = 0; index < teams; index++) {
            const distance = Math.max(span / 2 - safe * 1.2, 0);
            parts.push(...this.base(this.SIDES[index], this.polar(bearing + index * 360 / teams, distance), safe));
        }
        return [...parts, ...this.objective('Hold Area', { cx: 0, cy: 0 }, radius)];
    },

    shrink({ span, phases, last, drift }, random) {
        const parts = [];
        const factor = (last / span) ** (1 / (phases - 1));
        let radius = span / 2;
        let place = { cx: 0, cy: 0 };
        for (let index = 0; index < phases; index++) {
            if (index) {
                const next = radius * factor;
                // The square root spreads the centres evenly over the free space.
                const move = this.polar(random() * 360, Math.sqrt(random()) * (radius - next) * drift / 100);
                place = { cx: place.cx + move.cx, cy: place.cy + move.cy };
                radius = next;
            }
            const warmth = index / (phases - 1);
            const color = `#${[70 + 185 * warmth, 160 - 90 * warmth, 255 - 185 * warmth].map(part => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
            parts.push(this.area(`Phase ${index + 1}`, place, radius, color, { fillOpacity: 0.08 }));
        }
        return parts;
    }
};

window.MissionTemplates = MissionTemplates;
