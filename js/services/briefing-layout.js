/**
 * Briefing Layout
 *
 * Pure rules for a briefing slide: where things go, which grid lines and scale
 * bar fit, and what the legend says. Sizes are slide units. A slide is always
 * 1280 units wide.
 */
const BriefingLayout = {
    WIDTH: 1280,
    MARGIN: 32,
    HEADER: 76,
    FOOTER: 28,
    PANEL: 300,
    GAP: 24,
    PAPERS: {
        screen: { label: 'Screen (16:9)', height: 720 },
        a4: { label: 'A4 landscape', height: 905 }
    },
    NOTE_ROW: 21,
    LEGEND_ROW: 24,

    /** The map frame takes the shape of the map part it shows, within limits. The side panel gets the rest. */
    frames(paper, region) {
        const { height } = this.PAPERS[paper] || this.PAPERS.screen;
        const top = this.MARGIN + this.HEADER;
        const tall = height - top - this.FOOTER - this.MARGIN;
        const widest = this.WIDTH - this.MARGIN * 2 - this.PANEL - this.GAP;
        const width = Math.min(widest, Math.max(tall * 0.8, tall * region.width / region.height));
        const map = { x: this.MARGIN, y: top, width, height: tall };
        const panelX = map.x + width + this.GAP;
        return { height, map, panel: { x: panelX, y: top, width: this.WIDTH - this.MARGIN - panelX, height: tall } };
    },

    /** How the region is drawn in the frame: slide units per map pixel, and where map point 0, 0 goes. */
    fit(region, frame) {
        const scale = Math.min(frame.width / region.width, frame.height / region.height);
        return {
            scale,
            x: frame.x + frame.width / 2 - (region.x + region.width / 2) * scale,
            y: frame.y + frame.height / 2 - (region.y + region.height / 2) * scale
        };
    },

    /** 1, 2 or 5 times a power of ten: the largest one that is not above `value`. */
    niceBelow(value) {
        const power = 10 ** Math.floor(Math.log10(value));
        return [5, 2, 1].map(step => step * power).find(step => step <= value * 1.000001) ?? power;
    },

    scaleBar(unitsPerMetre) {
        const metres = this.niceBelow(200 / unitsPerMetre);
        return { metres, width: metres * unitsPerMetre };
    },

    /** Grid spacing in metres with lines at least 45 units apart. Never finer than the game's 100 m squares. */
    gridStep(unitsPerMetre) {
        return [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find(step => step * unitsPerMetre >= 45) || 100000;
    },

    /** World values of the lines between two limits. */
    gridLines(from, to, step) {
        const lines = [];
        for (let value = Math.ceil(from / step) * step; value <= to; value += step) lines.push(value);
        return lines;
    },

    /** Same three digits as the in-game grid. */
    gridLabel(value) {
        return value < 0 ? '' : String(Math.round(value / 100)).padStart(3, '0');
    },

    /**
     * Legend rows, top layer first. Markers of one type, side and colour share a row.
     * @param {Object[]} zones - zones shown on the slide, top first
     */
    legend(zones) {
        const rows = [];
        const markers = new Map();
        for (const zone of zones) {
            if (zone.shape !== 'marker') {
                rows.push({ zone, text: zone.name, count: 1 });
                continue;
            }
            const key = `${zone.markerType} ${zone.affiliation} ${zone.color}`;
            const known = markers.get(key);
            if (known) {
                known.count++;
                continue;
            }
            const row = {
                zone, count: 1,
                text: `${MarkerCatalog.TYPES[zone.markerType].label}, ${MarkerCatalog.AFFILIATIONS[zone.affiliation].label.toLowerCase()}`
            };
            markers.set(key, row);
            rows.push(row);
        }
        // One of a kind is clearer by its own name.
        for (const row of markers.values()) row.text = row.count === 1 ? row.zone.name : `${row.text} × ${row.count}`;
        return rows;
    },

    /** Keep the rows that fit and say how many do not. */
    fitLegend(rows, height) {
        const room = Math.max(1, Math.floor(height / this.LEGEND_ROW));
        if (rows.length <= room) return { rows, hidden: 0 };
        return { rows: rows.slice(0, room - 1), hidden: rows.length - room + 1 };
    },

    /** True when any part of the zone is inside the region. A box check is enough for a legend. */
    isInRegion(zone, region) {
        const box = this.box(zone);
        return box.x <= region.x + region.width && box.x + box.width >= region.x
            && box.y <= region.y + region.height && box.y + box.height >= region.y;
    },

    box(zone) {
        if (zone.shape === 'marker') return { x: zone.cx, y: zone.cy, width: 0, height: 0 };
        if (zone.shape === 'circle') return { x: zone.cx - zone.radius, y: zone.cy - zone.radius, width: zone.radius * 2, height: zone.radius * 2 };
        if (zone.shape === 'rectangle') return zone;
        return Utils.getPolygonBounds(ZoneGeometry.pathPoints(zone));
    },

    /** Break text into lines. `measure` gives the width of a string. Line breaks the user typed are kept. */
    wrap(text, width, measure) {
        const lines = [];
        for (const paragraph of text.split('\n')) {
            let line = '';
            for (let word of paragraph.split(' ')) {
                const joined = line ? `${line} ${word}` : word;
                if (measure(joined) <= width) {
                    line = joined;
                    continue;
                }
                if (line) lines.push(line);
                // A word longer than the line is cut.
                while (measure(word) > width && word.length > 1) {
                    let length = word.length - 1;
                    while (length > 1 && measure(word.slice(0, length)) > width) length--;
                    lines.push(word.slice(0, length));
                    word = word.slice(length);
                }
                line = word;
            }
            lines.push(line);
        }
        return lines;
    }
};

window.BriefingLayout = BriefingLayout;
