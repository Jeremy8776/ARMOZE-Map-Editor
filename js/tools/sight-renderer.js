/**
 * Sight Renderer
 *
 * Draws a line of sight on the map and the side view of the ground below it.
 */
class SightRenderer {
    static get SEEN() { return '#4ade80'; }
    static get HIDDEN() { return '#f87171'; }

    constructor(canvasCore, drawTag) {
        this.core = canvasCore;
        this.drawTag = drawTag;
    }

    draw(sight) {
        if (!sight) return;
        const from = this.core.mapToScreen(sight.from.x, sight.from.y);
        if (!sight.to) {
            this.dot(from, '#ffffff');
            return;
        }
        const to = this.core.mapToScreen(sight.to.x, sight.to.y);
        const { result } = sight;
        if (!result) {
            this.line(from, to, [{ from: 0, to: 1, visible: false }]);
            this.drawTag(['No height data here'], { x: to.x, y: to.y - 26 });
            return;
        }
        this.line(from, to, SightRenderer.runs(result.samples));
        this.dot(from, '#ffffff');
        this.dot(to, result.visible ? SightRenderer.SEEN : SightRenderer.HIDDEN);
        const climb = Math.round(result.end - result.start);
        this.drawTag([
            result.visible ? 'Can be seen' : `Hidden: ground at ${MapMeasure.formatDistance(result.blockedAt * result.distance)}`,
            `${MapMeasure.formatDistance(result.distance)}  ${MapMeasure.formatBearing(MapMeasure.bearing(sight.from, sight.to))}  ${climb < 0 ? '' : '+'}${climb} m`
        ], { x: to.x, y: to.y + (to.y < from.y ? -34 : 34) }, true);
        this.profile(result);
    }

    /** Join samples into stretches that are all seen or all hidden. */
    static runs(samples) {
        const runs = [];
        for (let index = 1; index < samples.length; index++) {
            const { t, visible } = samples[index];
            const last = runs.at(-1);
            if (last?.visible === visible) last.to = t;
            else runs.push({ from: samples[index - 1].t, to: t, visible });
        }
        return runs;
    }

    line(from, to, runs) {
        const { ctx } = this.core;
        const at = t => [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t];
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.lineWidth = 3;
        for (const run of runs) {
            ctx.strokeStyle = run.visible ? SightRenderer.SEEN : SightRenderer.HIDDEN;
            ctx.beginPath();
            ctx.moveTo(...at(run.from));
            ctx.lineTo(...at(run.to));
            ctx.stroke();
        }
        ctx.restore();
    }

    dot({ x, y }, color) {
        const { ctx } = this.core;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.stroke();
        ctx.restore();
    }

    /** Side view at the bottom of the canvas: the ground, and the straight line between the two people. */
    profile({ samples, eyeHeight, targetHeight, distance, visible }) {
        const { ctx, canvas } = this.core;
        const box = { width: Math.min(520, canvas.width - 40), height: 120 };
        box.x = (canvas.width - box.width) / 2;
        box.y = canvas.height - box.height - 20;
        const heights = samples.filter(sample => sample.ground !== null).map(sample => sample.ground);
        const low = Math.min(...heights);
        const high = Math.max(...heights, eyeHeight, targetHeight);
        const plot = { x: box.x + 48, y: box.y + 12, width: box.width - 62, height: box.height - 36 };
        const x = t => plot.x + t * plot.width;
        const y = height => plot.y + plot.height - (height - low) / Math.max(high - low, 1) * plot.height;

        ctx.save();
        ctx.fillStyle = 'rgba(10, 12, 15, 0.9)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        for (let index = 1; index < samples.length; index++) {
            const before = samples[index - 1];
            const sample = samples[index];
            if (before.ground === null || sample.ground === null) continue;
            ctx.beginPath();
            ctx.moveTo(x(before.t), plot.y + plot.height + 2);
            ctx.lineTo(x(before.t), y(before.ground));
            // Half a pixel wider, so no gaps show between the slices.
            ctx.lineTo(x(sample.t) + 0.5, y(sample.ground));
            ctx.lineTo(x(sample.t) + 0.5, plot.y + plot.height + 2);
            ctx.fillStyle = sample.visible ? 'rgba(74, 222, 128, 0.55)' : 'rgba(248, 113, 113, 0.55)';
            ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(x(0), y(eyeHeight));
        ctx.lineTo(x(1), y(targetHeight));
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = visible ? SightRenderer.SEEN : SightRenderer.HIDDEN;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.font = '700 11px "Share Tech Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(high)} m`, plot.x - 6, plot.y + 8);
        ctx.fillText(`${Math.round(low)} m`, plot.x - 6, plot.y + plot.height);
        ctx.fillText(MapMeasure.formatDistance(distance), plot.x + plot.width, box.y + box.height - 8);
        ctx.textAlign = 'left';
        ctx.fillText('0 m', plot.x, box.y + box.height - 8);
        ctx.restore();
    }
}

window.SightRenderer = SightRenderer;
