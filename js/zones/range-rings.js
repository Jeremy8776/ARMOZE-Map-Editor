/**
 * Range Rings
 *
 * Dashed circles around a marker, each with its distance. A marker keeps
 * `ringStep` (metres between rings) and `ringCount`. `metresPerPixel` is the
 * map scale, `unit` is how many map pixels one style pixel covers.
 */
const RangeRings = {
    MAX_COUNT: 10,
    MAX_STEP: 20000,

    /** Both values are needed. Anything else means no rings. */
    fields({ ringStep, ringCount }) {
        const step = Number(ringStep);
        const count = Math.round(Number(ringCount));
        if (!(step > 0 && step <= this.MAX_STEP && count > 0)) return { ringStep: undefined, ringCount: undefined };
        return { ringStep: step, ringCount: Math.min(count, this.MAX_COUNT) };
    },

    /** @returns {Array<{metres: number, radius: number}>} radius in map pixels */
    list(zone, metresPerPixel) {
        const { ringStep, ringCount } = this.fields(zone);
        if (!ringStep || !(metresPerPixel > 0)) return [];
        return Array.from({ length: ringCount }, (_, index) => {
            const metres = ringStep * (index + 1);
            return { metres, radius: metres / metresPerPixel };
        });
    },

    draw(ctx, zone, { unit = 1, metresPerPixel = 1 } = {}) {
        const rings = this.list(zone, metresPerPixel);
        if (!rings.length) return;
        ctx.save();
        ctx.font = `700 ${11 * unit}px "Share Tech Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        for (const { metres, radius } of rings) {
            ctx.setLineDash([8 * unit, 6 * unit]);
            ctx.beginPath();
            ctx.arc(zone.cx, zone.cy, radius, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
            ctx.lineWidth = 4 * unit;
            ctx.stroke();
            ctx.strokeStyle = zone.color;
            ctx.lineWidth = 2 * unit;
            ctx.stroke();

            if (radius < 30 * unit) continue; // no room beside the symbol
            const text = MapMeasure.formatDistance(metres);
            ctx.setLineDash([]);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
            ctx.lineWidth = 4 * unit;
            ctx.strokeText(text, zone.cx, zone.cy - radius);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(text, zone.cx, zone.cy - radius);
        }
        ctx.restore();
    }
};

window.RangeRings = RangeRings;
