/**
 * Terrain Renderer
 *
 * Draws shading and contours under the layers, in the editor and in exported
 * pictures of the map. Contours are built in blocks, only for the part in view
 * and only as finely as the zoom can show, and kept until something changes.
 */
class TerrainRenderer {
    static get BLOCK() { return 128; }
    static get MAX_BLOCKS() { return 600; }
    static get MAX_SHADE_SIDE() { return 2048; }

    constructor(app) {
        this.app = app;
        this.blocks = new Map();
        this.blocksFor = null;
        this.shadeKey = '';
        this.shadeMap = null;
        this.shadeCanvas = null;
    }

    /** Draw into the editor canvas. */
    draw() {
        const { core } = this.app;
        this.paint(core.ctx, { zoom: core.zoom, x: core.panX, y: core.panY, unit: 1, width: core.canvas.width, height: core.canvas.height });
    }

    /** Draw in map pixels. `part` is what will be seen: left, top, and the right and bottom edge as width and height. */
    drawExport(ctx, unit, part = {}) {
        const { mapWidth, mapHeight } = this.app.core;
        this.paint(ctx, { zoom: 1, x: 0, y: 0, unit, width: mapWidth, height: mapHeight, ...part });
    }

    /** @param {Object} view - zoom and pan of the target, its edges, and pixels per style pixel */
    paint(ctx, view) {
        const { terrain } = this.app;
        if (!terrain.current) return;
        const { map } = terrain.current;
        const rect = terrain.rect();
        const area = {
            x: rect.x * view.zoom + view.x, y: rect.y * view.zoom + view.y,
            width: rect.width * view.zoom, height: rect.height * view.zoom
        };
        ctx.save();
        ctx.beginPath();
        ctx.rect(view.x, view.y, this.app.core.mapWidth * view.zoom, this.app.core.mapHeight * view.zoom);
        ctx.clip();
        if (this.canShade()) {
            ctx.globalAlpha = terrain.settings.strength / 100;
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(this.shading(map, rect), area.x, area.y, area.width, area.height);
            ctx.globalAlpha = 1;
        }
        if (terrain.settings.contours) this.paintContours(ctx, map, area, view);
        ctx.restore();
    }

    canShade() {
        const { settings, hasScale } = this.app.terrain;
        return settings.shading !== 'none' && hasScale;
    }

    shading(map, rect) {
        const { settings } = this.app.terrain;
        const cell = rect.width / map.cols * this.app.coordinateSystem.getSettings().scale;
        const key = `${settings.shading} ${cell}`;
        if (this.shadeKey !== key || this.shadeMap !== map) {
            const step = Math.ceil(Math.max(map.cols, map.rows) / TerrainRenderer.MAX_SHADE_SIDE);
            const { width, height, pixels } = TerrainAnalysis.shade(map, settings.shading, cell, step);
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
            Object.assign(this, { shadeKey: key, shadeMap: map, shadeCanvas: canvas });
        }
        return this.shadeCanvas;
    }

    /** Samples to skip so that one cell is a few pixels on the target. */
    static stepFor(pixelsPerCell) {
        let step = 1;
        while (step < 64 && pixelsPerCell * step < 3) step *= 2;
        return step;
    }

    paintContours(ctx, map, area, view) {
        const { interval } = this.app.terrain;
        const cellWidth = area.width / map.cols;
        const cellHeight = area.height / map.rows;
        const { unit } = view;
        const step = TerrainRenderer.stepFor(Math.min(cellWidth, cellHeight) / unit);
        const size = TerrainRenderer.BLOCK * step;
        // When the map is far away only the thick lines have room.
        const thin = interval / this.steepness(map, cellWidth) > 1.5 * unit;

        const labels = [];
        const range = (from, cell, start, limit, count) => [
            Math.max(0, Math.floor((start - from) / cell / size)),
            Math.min(Math.ceil(count / size), Math.ceil((limit - from) / cell / size))
        ];
        const [firstCol, lastCol] = range(area.x, cellWidth, view.left || 0, view.width, map.cols);
        const [firstRow, lastRow] = range(area.y, cellHeight, view.top || 0, view.height, map.rows);
        for (let row = firstRow; row < lastRow; row++) {
            for (let col = firstCol; col < lastCol; col++) {
                const block = this.block(map, interval, step, col, row);
                ctx.save();
                ctx.translate(area.x, area.y);
                ctx.scale(cellWidth, cellHeight);
                const scale = 2 / (cellWidth + cellHeight);
                for (const [path, color, width] of [
                    [thin && block.thin, 'rgba(120, 72, 30, 0.75)', 0.8], [block.thick, 'rgba(120, 72, 30, 0.95)', 1.6],
                    [thin && block.seaThin, 'rgba(40, 110, 190, 0.6)', 0.8], [block.seaThick, 'rgba(40, 110, 190, 0.85)', 1.6]
                ]) {
                    if (!path) continue;
                    ctx.strokeStyle = color;
                    ctx.lineWidth = width * unit * scale;
                    ctx.stroke(path);
                }
                ctx.restore();
                if (size * cellWidth > 90 * unit) labels.push(...block.labels);
            }
        }
        this.paintLabels(ctx, labels, { area, cellWidth, cellHeight, unit });
    }

    /** Typical steep climb in metres per target pixel, used to decide if thin lines would merge. */
    steepness(map, pixelsPerCell) {
        return Math.max((map.max - map.min) * 6 / (map.cols * pixelsPerCell), 1e-9);
    }

    block(map, interval, step, col, row) {
        const owner = this.blocksFor;
        if (owner?.map !== map || owner.interval !== interval) {
            this.blocks.clear();
            this.blocksFor = { map, interval };
        }
        const key = `${step} ${col} ${row}`;
        let block = this.blocks.get(key);
        if (block) return block;
        if (this.blocks.size >= TerrainRenderer.MAX_BLOCKS) this.blocks.delete(this.blocks.keys().next().value);
        const size = TerrainRenderer.BLOCK * step;
        const lines = TerrainAnalysis.contours(map, interval, { col: col * size, row: row * size, cols: size, rows: size, step });
        block = { thin: null, thick: null, seaThin: null, seaThick: null, labels: [] };
        for (const [level, segments] of lines) {
            const thick = level % TerrainAnalysis.INDEX_EVERY === 0;
            const kind = `${level < 0 ? 'sea' : ''}${thick ? 'Thick' : 'Thin'}`.replace(/^T/, 't');
            const path = block[kind] ||= new Path2D();
            for (let at = 0; at < segments.length; at += 4) {
                path.moveTo(segments[at], segments[at + 1]);
                path.lineTo(segments[at + 2], segments[at + 3]);
            }
            if (thick && level) {
                const at = Math.floor(segments.length / 8) * 4;
                block.labels.push({ text: String(level * interval), points: segments.slice(at, at + 4) });
            }
        }
        this.blocks.set(key, block);
        return block;
    }

    paintLabels(ctx, labels, { area, cellWidth, cellHeight, unit }) {
        const placed = [];
        ctx.font = `700 ${10 * unit}px "Share Tech Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        for (const { text, points: [x1, y1, x2, y2] } of labels) {
            const x = area.x + (x1 + x2) / 2 * cellWidth;
            const y = area.y + (y1 + y2) / 2 * cellHeight;
            if (placed.some(other => Math.hypot(other.x - x, other.y - y) < 70 * unit)) continue;
            placed.push({ x, y });
            let angle = Math.atan2((y2 - y1) * cellHeight, (x2 - x1) * cellWidth);
            if (Math.abs(angle) > Math.PI / 2) angle += Math.PI; // never upside down
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            ctx.strokeStyle = 'rgba(255, 250, 235, 0.85)';
            ctx.lineWidth = 3 * unit;
            ctx.strokeText(text, 0, 0);
            ctx.fillStyle = '#5a3312';
            ctx.fillText(text, 0, 0);
            ctx.restore();
        }
    }
}

window.TerrainRenderer = TerrainRenderer;
