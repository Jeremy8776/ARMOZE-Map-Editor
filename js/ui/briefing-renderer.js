/**
 * Briefing Renderer
 *
 * Draws one slide: title, map with zones and grid, notes, legend, scale bar
 * and north arrow. The map part uses the same painters as the image export.
 */
class BriefingRenderer {
    static get INK() { return '#14181d'; }
    static get MUTED() { return '#5b6570'; }
    static get FONT() { return '"Inter", "Segoe UI", sans-serif'; }
    /** Scale bar and north arrow, at the bottom of the side panel. */
    static get SCALE_HEIGHT() { return 66; }

    constructor(app) {
        this.app = app;
    }

    /** @param {number} pixels - output pixels for each slide unit */
    render({ briefing, slide, number, total, paper, date }, pixels) {
        const { core } = this.app;
        const region = slide.view || { x: 0, y: 0, width: core.mapWidth, height: core.mapHeight };
        const frames = BriefingLayout.frames(paper, region);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(BriefingLayout.WIDTH * pixels);
        canvas.height = Math.round(frames.height * pixels);
        const ctx = canvas.getContext('2d');
        ctx.scale(pixels, pixels);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, BriefingLayout.WIDTH, frames.height);

        const view = BriefingLayout.fit(region, frames.map);
        this.drawHeader(ctx, briefing.title, slide.title);
        this.drawMap(ctx, slide, frames.map, view);
        this.drawPanel(ctx, slide, frames, view);
        this.text(ctx, `${date}   ${number} / ${total}`, BriefingLayout.WIDTH - BriefingLayout.MARGIN, frames.height - 24, { size: 12, color: BriefingRenderer.MUTED, align: 'right' });
        return canvas;
    }

    text(ctx, value, x, y, { size = 14, weight = 400, color = BriefingRenderer.INK, align = 'left', width } = {}) {
        ctx.font = `${weight} ${size}px ${BriefingRenderer.FONT}`;
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(width ? this.shorten(ctx, value, width) : value, x, y);
    }

    shorten(ctx, value, width) {
        if (ctx.measureText(value).width <= width) return value;
        let end = value.length;
        while (end > 1 && ctx.measureText(`${value.slice(0, end)}…`).width > width) end--;
        return `${value.slice(0, end).trimEnd()}…`;
    }

    drawHeader(ctx, title, slideTitle) {
        const { MARGIN, WIDTH } = BriefingLayout;
        const width = WIDTH - MARGIN * 2;
        const main = slideTitle || title || 'Briefing';
        if (slideTitle && title) this.text(ctx, title, MARGIN, MARGIN + 14, { size: 14, weight: 600, color: BriefingRenderer.MUTED, width });
        this.text(ctx, main, MARGIN, MARGIN + 50, { size: 32, weight: 700, width });
    }

    /** Zones on this slide, top first, whatever is hidden in the editor now. */
    layersOf(slide) {
        const wanted = new Set(slide.layers);
        return this.app.layerOrderService.getLayers({ order: 'bottom-first' })
            .filter(({ id }) => wanted.has(id))
            .map(layer => ({ ...layer, item: { ...layer.item, visible: true } }));
    }

    drawMap(ctx, slide, frame, view) {
        const { exportRenderer } = this.app.renderer;
        const unit = 1 / view.scale; // map pixels for one slide unit
        ctx.save();
        ctx.beginPath();
        ctx.rect(frame.x, frame.y, frame.width, frame.height);
        ctx.clip();
        ctx.fillStyle = '#e8ebee';
        ctx.fillRect(frame.x, frame.y, frame.width, frame.height);
        ctx.save();
        ctx.translate(view.x, view.y);
        ctx.scale(view.scale, view.scale);
        ctx.imageSmoothingQuality = 'high';
        const part = { left: (frame.x - view.x) * unit, top: (frame.y - view.y) * unit };
        exportRenderer.paintMap(ctx, unit, { ...part, width: part.left + frame.width * unit, height: part.top + frame.height * unit });
        ctx.restore();
        this.drawGrid(ctx, frame, view);
        ctx.save();
        ctx.translate(view.x, view.y);
        ctx.scale(view.scale, view.scale);
        exportRenderer.paintLayers(ctx, unit, this.layersOf(slide));
        ctx.restore();
        this.drawGridLabels(ctx, frame, view);
        ctx.restore();
        ctx.strokeStyle = BriefingRenderer.INK;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(frame.x, frame.y, frame.width, frame.height);
    }

    get isCalibrated() {
        return this.app.tabManager.isCalibrated();
    }

    /** Lines as {position, label} for both directions, in slide units. Empty without a scale. */
    gridLines(frame, view) {
        if (!this.isCalibrated) return { step: 0, east: [], north: [] };
        const { coordinateSystem, core } = this.app;
        const { scale } = coordinateSystem.getSettings();
        const step = BriefingLayout.gridStep(view.scale / scale);
        const toMap = (x, y) => ({ x: (x - view.x) / view.scale, y: (y - view.y) / view.scale });
        const inMap = (value, limit) => Math.min(Math.max(value, 0), limit);
        const first = toMap(frame.x, frame.y + frame.height);
        const last = toMap(frame.x + frame.width, frame.y);
        const from = coordinateSystem.mapToWorld({ x: inMap(first.x, core.mapWidth), y: inMap(first.y, core.mapHeight) });
        const to = coordinateSystem.mapToWorld({ x: inMap(last.x, core.mapWidth), y: inMap(last.y, core.mapHeight) });
        const line = (value, position) => ({ position, label: BriefingLayout.gridLabel(value), major: value % (step * 5) === 0 });
        return {
            step,
            east: BriefingLayout.gridLines(from.x, to.x, step)
                .map(x => line(x, coordinateSystem.worldToMap({ x, z: 0 }).x * view.scale + view.x)),
            north: BriefingLayout.gridLines(from.z, to.z, step)
                .map(z => line(z, coordinateSystem.worldToMap({ x: 0, z }).y * view.scale + view.y))
        };
    }

    drawGrid(ctx, frame, view) {
        const { east, north } = this.gridLines(frame, view);
        const stroke = (major, x1, y1, x2, y2) => {
            ctx.strokeStyle = major ? 'rgba(10, 20, 30, 0.45)' : 'rgba(10, 20, 30, 0.25)';
            ctx.lineWidth = major ? 1 : 0.75;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        };
        east.forEach(({ position, major }) => stroke(major, position, frame.y, position, frame.y + frame.height));
        north.forEach(({ position, major }) => stroke(major, frame.x, position, frame.x + frame.width, position));
    }

    drawGridLabels(ctx, frame, view) {
        const { east, north } = this.gridLines(frame, view);
        const tag = (label, x, y) => {
            if (!label) return;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.fillRect(x - 14, y - 8, 28, 15);
            this.text(ctx, label, x, y + 4, { size: 11, weight: 600, align: 'center' });
        };
        for (const { position, label } of east) {
            if (position > frame.x + 36 && position < frame.x + frame.width - 16) tag(label, position, frame.y + frame.height - 9);
        }
        for (const { position, label } of north) {
            if (position > frame.y + 10 && position < frame.y + frame.height - 24) tag(label, frame.x + 16, position);
        }
    }

    // ==================== SIDE PANEL ====================

    drawPanel(ctx, slide, { map, panel }, view) {
        const bottom = this.drawScale(ctx, panel, map, view);
        let y = panel.y;
        const legend = BriefingLayout.legend(this.legendZones(slide, map, view));
        if (slide.notes) y = this.drawNotes(ctx, slide.notes, panel, y, bottom, legend.length);
        if (legend.length) this.drawLegend(ctx, legend, panel, y, bottom);
    }

    legendZones(slide, frame, view) {
        const region = {
            x: (frame.x - view.x) / view.scale, y: (frame.y - view.y) / view.scale,
            width: frame.width / view.scale, height: frame.height / view.scale
        };
        return this.layersOf(slide).filter(({ kind, item }) => kind === 'zone' && BriefingLayout.isInRegion(item, region))
            .map(({ item }) => item).reverse();
    }

    heading(ctx, value, x, y) {
        this.text(ctx, value.toUpperCase(), x, y + 11, { size: 12, weight: 700, color: BriefingRenderer.MUTED });
        return y + 26;
    }

    drawNotes(ctx, notes, panel, top, bottom, legendRows) {
        let y = this.heading(ctx, 'Notes', panel.x, top);
        ctx.font = `400 15px ${BriefingRenderer.FONT}`;
        const lines = BriefingLayout.wrap(notes, panel.width, value => ctx.measureText(value).width);
        const room = Math.max(1, this.noteRoom(bottom - top, legendRows));
        const shown = lines.slice(0, room);
        if (lines.length > room) shown[room - 1] = `${shown[room - 1]} …`;
        for (const line of shown) {
            this.text(ctx, line, panel.x, y + 14, { size: 15 });
            y += BriefingLayout.NOTE_ROW;
        }
        return y + 18;
    }

    /** Note lines under the heading, with room left for a few legend rows. */
    noteRoom(height, legendRows) {
        const legend = legendRows ? 40 + Math.min(legendRows, 5) * BriefingLayout.LEGEND_ROW : 0;
        return Math.floor((height - 26 - legend) / BriefingLayout.NOTE_ROW);
    }

    /** How many note lines fit is not known until drawing, so the window can ask. */
    notesFit(slide, paper) {
        const { core } = this.app;
        const region = slide.view || { x: 0, y: 0, width: core.mapWidth, height: core.mapHeight };
        const frames = BriefingLayout.frames(paper, region);
        const legendRows = BriefingLayout.legend(this.legendZones(slide, frames.map, BriefingLayout.fit(region, frames.map))).length;
        const { ctx } = core;
        ctx.save();
        ctx.font = `400 15px ${BriefingRenderer.FONT}`;
        const lines = BriefingLayout.wrap(slide.notes, frames.panel.width, value => ctx.measureText(value).width).length;
        ctx.restore();
        return lines <= this.noteRoom(frames.panel.height - BriefingRenderer.SCALE_HEIGHT, legendRows);
    }

    drawLegend(ctx, legend, panel, top, bottom) {
        let y = this.heading(ctx, 'Legend', panel.x, top);
        const { rows, hidden } = BriefingLayout.fitLegend(legend, bottom - y);
        for (const { zone, text } of rows) {
            this.drawSwatch(ctx, zone, panel.x, y);
            this.text(ctx, text, panel.x + 42, y + 14, { size: 14, width: panel.width - 42 });
            y += BriefingLayout.LEGEND_ROW;
        }
        if (hidden) this.text(ctx, `and ${hidden} more`, panel.x + 42, y + 14, { size: 13, color: BriefingRenderer.MUTED });
    }

    /** A small sample of the zone, 30 by 18. */
    drawSwatch(ctx, zone, x, y) {
        ctx.save();
        // A grey ground, so white routes show on white paper.
        ctx.fillStyle = '#b4bac1';
        ctx.fillRect(x - 2, y - 2, 34, 22);
        if (zone.shape === 'marker') {
            MarkerSymbols.draw(ctx, { ...zone, cx: x + 15, cy: y + 9 }, { unit: 0.55 });
        } else {
            const isPath = ZoneGeometry.isOpen(zone);
            const sample = isPath
                ? { ...zone, shape: 'polyline', points: [{ x: x + 3, y: y + 9 }, { x: x + 27, y: y + 9 }] }
                : { ...zone, shape: 'rectangle', x: x + 1, y: y + 1, width: 28, height: 16 };
            ZoneShapePainter.draw(ctx, sample, { unit: 0.6, createPattern: (...args) => this.app.renderer.createZonePattern(...args) });
        }
        ctx.restore();
    }

    /** Scale bar, grid size and north arrow at the bottom. @returns {number} top of what it drew */
    drawScale(ctx, panel, map, view) {
        const base = panel.y + panel.height;
        const top = base - BriefingRenderer.SCALE_HEIGHT;
        this.drawNorth(ctx, panel.x + panel.width - 14, base - 28);
        if (!this.isCalibrated) {
            this.text(ctx, 'Map not calibrated: no scale or grid.', panel.x, base - 4, { size: 13, color: BriefingRenderer.MUTED, width: panel.width - 40 });
            return top;
        }
        const { scale } = this.app.coordinateSystem.getSettings();
        const bar = BriefingLayout.scaleBar(view.scale / scale);
        const y = base - 34;
        for (let part = 0; part < 4; part++) {
            ctx.fillStyle = part % 2 ? '#ffffff' : BriefingRenderer.INK;
            ctx.fillRect(panel.x + part * bar.width / 4, y, bar.width / 4, 7);
        }
        ctx.strokeStyle = BriefingRenderer.INK;
        ctx.lineWidth = 1;
        ctx.strokeRect(panel.x, y, bar.width, 7);
        const distance = value => (value >= 1000 ? `${value / 1000} km` : `${value} m`);
        this.text(ctx, '0', panel.x, y - 6, { size: 12 });
        this.text(ctx, distance(bar.metres), panel.x + bar.width, y - 6, { size: 12, align: 'right' });
        this.text(ctx, `Grid lines every ${distance(this.gridLines(map, view).step)}`, panel.x, base - 4, { size: 12, color: BriefingRenderer.MUTED });
        return top;
    }

    drawNorth(ctx, x, y) {
        ctx.fillStyle = BriefingRenderer.INK;
        ctx.beginPath();
        MarkerSymbols.path(ctx, [[x, y - 22], [x + 9, y + 6], [x, y], [x - 9, y + 6]], true);
        ctx.fill();
        this.text(ctx, 'N', x, y + 24, { size: 14, weight: 700, align: 'center' });
    }
}

window.BriefingRenderer = BriefingRenderer;
