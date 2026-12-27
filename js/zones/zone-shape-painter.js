/**
 * Zone Shape Painter
 *
 * The one place that draws a zone's fill, border and line ends. The editor and
 * the image export both use it, so an exported zone cannot drift from the one
 * on screen.
 *
 * Geometry is in map pixels. `unit` is how many map pixels one style pixel
 * covers: 1 / zoom in the editor, the chosen annotation scale in an export.
 * `metresPerPixel` is the map scale, for range rings.
 */
class ZoneShapePainter {
    static draw(ctx, zone, { unit = 1, extraWidth = 0, createPattern = null, metresPerPixel = 1 } = {}) {
        if (zone.shape === 'marker') {
            RangeRings.draw(ctx, zone, { unit, metresPerPixel });
            MarkerSymbols.draw(ctx, zone, { unit, highlight: extraWidth });
            return;
        }

        const fillOpacity = zone.fillOpacity !== undefined ? zone.fillOpacity : (zone.opacity || 0.4);
        const strokeColor = Utils.hexToRgba(zone.color, zone.borderOpacity !== undefined ? zone.borderOpacity : 1.0);
        const width = (zone.borderWidth || 3) + extraWidth;

        ctx.fillStyle = ZoneShapePainter.fillStyle(ctx, zone, fillOpacity, createPattern);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = width * unit;
        ctx.setLineDash(ZoneShapePainter.dash(zone.style, width).map(length => length * unit));

        if (ZoneGeometry.isOpen(zone)) {
            ZoneShapePainter.drawPath(ctx, ZoneGeometry.pathPoints(zone), width, unit, strokeColor);
            if (zone.routeType === 'patrol') ZoneShapePainter.drawArrows(ctx, zone.points, width, unit);
        } else if (ZoneShapePainter.tracePath(ctx, zone)) {
            ctx.fill();
            ctx.stroke();
        }
        ctx.setLineDash([]);
    }

    static fillStyle(ctx, zone, opacity, createPattern) {
        const pattern = zone.fillPattern && zone.fillPattern !== 'solid' && createPattern?.(
            ctx, zone.fillPattern, zone.color, opacity,
            zone.patternDensity || 20, zone.patternAngle || 0, zone.patternThickness || 2
        );
        return pattern || Utils.hexToRgba(zone.color, opacity);
    }

    static dash(style, width) {
        if (style === 'dashed') return [width * 5, width * 3];
        if (style === 'dotted') return [width * 1.5, width * 1.5];
        return [];
    }

    /** @returns {boolean} false when the zone has no closed outline to draw */
    static tracePath(ctx, zone) {
        if (zone.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(zone.cx, zone.cy, zone.radius, 0, Math.PI * 2);
            return true;
        }
        if (zone.shape === 'rectangle') {
            ctx.beginPath();
            ctx.rect(zone.x, zone.y, zone.width, zone.height);
            return true;
        }
        if (!zone.points?.length) return false;
        ctx.beginPath();
        ctx.moveTo(zone.points[0].x, zone.points[0].y);
        for (let i = 1; i < zone.points.length; i++) ctx.lineTo(zone.points[i].x, zone.points[i].y);
        ctx.closePath();
        return true;
    }

    /** Direction of travel: one arrow in the middle of each leg that has room for it. */
    static drawArrows(ctx, points, width, unit) {
        const size = (width * 2 + 6) * unit;
        points.slice(1).forEach((end, index) => {
            const start = points[index];
            const length = Math.hypot(end.x - start.x, end.y - start.y);
            if (length < size * 2.5) return;
            const x = (end.x - start.x) / length;
            const y = (end.y - start.y) / length;
            const tip = { x: (start.x + end.x) / 2 + x * size / 2, y: (start.y + end.y) / 2 + y * size / 2 };
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.lineTo(tip.x - x * size - y * size * 0.6, tip.y - y * size + x * size * 0.6);
            ctx.lineTo(tip.x - x * size + y * size * 0.6, tip.y - y * size - x * size * 0.6);
            ctx.closePath();
            ctx.fill();
        });
    }

    static drawPath(ctx, points, width, unit, strokeColor) {
        if (points.length < 2) return;
        ctx.lineWidth = (width + 2) * unit;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = strokeColor;
        const radius = (width + 1) * unit;
        for (const { x, y } of [points[0], points[points.length - 1]]) {
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

window.ZoneShapePainter = ZoneShapePainter;
