/**
 * Measure Renderer
 *
 * Draws what helps to read the map but is not a layer: the current
 * measurement, and the mark at a place the user jumped to.
 */
class MeasureRenderer {
    constructor(canvasCore) {
        this.core = canvasCore;
        this.mark = null;
        this.labelUtils = new ZoneLabelUtils(canvasCore);
    }

    drawMeasurement(measurement) {
        if (!measurement || measurement.points.length < 1) return;
        const { ctx } = this.core;
        const settings = this.core.coordinateSystem.getSettings();
        const unit = MapMeasure.unit(settings);
        const { closed } = measurement;
        const points = closed ? [...measurement.points, measurement.points[0]] : measurement.points;
        const screen = points.map(({ x, y }) => this.core.mapToScreen(x, y));

        ctx.save();
        ctx.beginPath();
        screen.forEach(({ x, y }, index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (closed) {
            ctx.fillStyle = 'rgba(255, 230, 109, 0.16)';
            ctx.fill();
        }
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#ffe66d';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffe66d';
        screen.forEach(({ x, y }) => {
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();

        points.slice(1).forEach((point, index) => {
            const from = points[index];
            const length = Utils.distance(from, point);
            if (length * this.core.zoom < 60) return; // no room, and the total still counts it
            this.drawTag(
                [`${MapMeasure.formatDistance(length * settings.scale, unit)}  ${MapMeasure.formatBearing(MapMeasure.bearing(from, point))}`],
                { x: (screen[index].x + screen[index + 1].x) / 2, y: (screen[index].y + screen[index + 1].y) / 2 }
            );
        });

        const total = MapMeasure.formatDistance(MapMeasure.pathLength(points) * settings.scale, unit);
        if (closed) {
            const area = MapMeasure.formatArea(MapMeasure.polygonArea(measurement.points) * settings.scale ** 2, unit);
            const box = Utils.getPolygonBounds(screen);
            this.drawTag([`Area ${area}`, `Edge ${total}`], { x: box.x + box.width / 2, y: box.y + box.height / 2 }, true);
        } else if (points.length > 2) {
            const last = screen[screen.length - 1];
            this.drawTag([`Total ${total}`], { x: last.x, y: last.y + 26 }, true);
        }
    }

    /** Lines of text in a box centred on a screen point. */
    drawTag(lines, { x, y }, strong = false) {
        const { ctx } = this.core;
        ctx.save();
        ctx.font = '700 12px "Share Tech Mono", monospace';
        const width = Math.max(...lines.map(line => ctx.measureText(line).width)) + 14;
        const height = lines.length * 16 + 6;
        this.labelUtils.roundRect(ctx, x - width / 2, y - height / 2, width, height, 6);
        ctx.fillStyle = strong ? '#ffe66d' : 'rgba(10, 12, 15, 0.88)';
        ctx.fill();
        ctx.fillStyle = strong ? '#0a0c0f' : '#ffe66d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((line, index) => ctx.fillText(line, x, y - height / 2 + 11 + index * 16));
        ctx.restore();
    }

    /** The place jumped to. A grid square is drawn at its real size. */
    drawMark() {
        if (!this.mark) return;
        const { ctx } = this.core;
        const { x, y } = this.core.mapToScreen(this.mark.x, this.mark.y);
        const half = Math.max(this.mark.size * this.core.zoom / 2, 6);
        ctx.save();
        for (const [color, width] of [['rgba(0, 0, 0, 0.65)', 5], ['#ffe66d', 2]]) {
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.strokeRect(x - half, y - half, half * 2, half * 2);
            ctx.beginPath();
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                ctx.moveTo(x + dx * (half + 4), y + dy * (half + 4));
                ctx.lineTo(x + dx * (half + 22), y + dy * (half + 22));
            }
            ctx.stroke();
        }
        ctx.restore();
        this.drawTag([this.mark.label], { x, y: y - half - 36 });
    }
}

window.MeasureRenderer = MeasureRenderer;
