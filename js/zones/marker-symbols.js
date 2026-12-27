/**
 * Marker Symbols
 *
 * Draws a mission marker as a NATO-style symbol: the frame shape shows the
 * side, the sign inside shows the type. Symbols keep one size on screen.
 * `unit` is how many map pixels one style pixel covers (see ZoneShapePainter).
 *
 * All drawing below is in style pixels around (0, 0). Signs fit in a box
 * 26 wide and 16 high, which every frame has room for.
 */
const MarkerSymbols = {
    /** Half the space a symbol takes up, for clicking and for the label under it. */
    HALF_WIDTH: 20,
    HALF_HEIGHT: 18,

    contains(zone, point, unit) {
        return Math.abs(point.x - zone.cx) <= this.HALF_WIDTH * unit && Math.abs(point.y - zone.cy) <= this.HALF_HEIGHT * unit;
    },

    draw(ctx, zone, { unit = 1, highlight = 0 } = {}) {
        const ink = Utils.hexToRgba('#101418', zone.borderOpacity ?? 1);
        ctx.save();
        ctx.translate(zone.cx, zone.cy);
        ctx.scale(unit, unit);
        ctx.setLineDash([]);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'butt';

        this.traceFrame(ctx, zone.affiliation);
        // The light edge keeps the dark frame readable on dark terrain.
        ctx.strokeStyle = highlight ? '#ffffff' : 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 4 + highlight * 2;
        ctx.stroke();
        ctx.fillStyle = Utils.hexToRgba(zone.color, zone.fillOpacity ?? 1);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.clip();
        ctx.fillStyle = ink;
        (this.SIGNS[zone.markerType] || this.SIGNS.objective)(ctx);
        ctx.restore();
    },

    traceFrame(ctx, affiliation) {
        ctx.beginPath();
        if (affiliation === 'hostile') {
            this.path(ctx, [[0, -18], [20, 0], [0, 18], [-20, 0]], true);
        } else if (affiliation === 'neutral') {
            ctx.rect(-15, -15, 30, 30);
        } else if (affiliation === 'unknown') {
            // Four lobes, clockwise from the top.
            ctx.arc(0, -8, 9, Math.PI, 0);
            ctx.arc(10, 0, 9, -Math.PI / 2, Math.PI / 2);
            ctx.arc(0, 8, 9, 0, Math.PI);
            ctx.arc(-10, 0, 9, Math.PI / 2, -Math.PI / 2);
            ctx.closePath();
        } else {
            ctx.rect(-19, -12, 38, 24);
        }
    },

    path(ctx, points, close = false) {
        points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (close) ctx.closePath();
    },

    line(ctx, ...paths) {
        ctx.beginPath();
        paths.forEach(points => MarkerSymbols.path(ctx, points));
        ctx.stroke();
    },

    text(ctx, value) {
        ctx.font = '700 13px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(value, 0, 1);
    },

    SIGNS: {
        spawn(ctx) {
            MarkerSymbols.line(ctx, [[0, -8], [0, 4]], [[-8, 7], [8, 7]]);
            ctx.beginPath();
            MarkerSymbols.path(ctx, [[-5, -1], [5, -1], [0, 5]], true);
            ctx.fill();
        },
        objective(ctx) {
            MarkerSymbols.line(ctx, [[-5, 8], [-5, -8]]);
            ctx.beginPath();
            MarkerSymbols.path(ctx, [[-5, -8], [8, -4], [-5, 1]], true);
            ctx.fill();
        },
        vehicle(ctx) {
            ctx.beginPath();
            MarkerSymbols.path(ctx, [[-10, 3], [-10, -5], [3, -5], [3, -2], [8, -2], [10, 1], [10, 3]], true);
            ctx.stroke();
            for (const x of [-5, 6]) {
                ctx.beginPath();
                ctx.arc(x, 5, 2.6, 0, Math.PI * 2);
                ctx.fill();
            }
        },
        infantry(ctx) { MarkerSymbols.line(ctx, [[-19, -12], [19, 12]], [[-19, 12], [19, -12]]); },
        armour(ctx) {
            ctx.beginPath();
            ctx.ellipse(0, 0, 12, 6, 0, 0, Math.PI * 2);
            ctx.stroke();
        },
        recon(ctx) { MarkerSymbols.line(ctx, [[-19, 12], [19, -12]]); },
        artillery(ctx) {
            ctx.beginPath();
            ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
            ctx.fill();
        },
        hq(ctx) { MarkerSymbols.text(ctx, 'HQ'); },
        medical(ctx) { MarkerSymbols.line(ctx, [[-20, 0], [20, 0]], [[0, -18], [0, 18]]); },
        supply(ctx) { MarkerSymbols.line(ctx, [[-20, 6], [20, 6]]); },
        air(ctx) {
            ctx.beginPath();
            MarkerSymbols.path(ctx, [[0, 0], [-11, -5], [-11, 5]], true);
            MarkerSymbols.path(ctx, [[0, 0], [11, -5], [11, 5]], true);
            ctx.fill();
        },
        engineer(ctx) { MarkerSymbols.line(ctx, [[-10, 6], [-10, -5], [10, -5], [10, 6]], [[0, -5], [0, 6]]); }
    }
};

window.MarkerSymbols = MarkerSymbols;
