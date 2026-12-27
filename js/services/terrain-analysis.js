/**
 * Terrain Analysis
 *
 * Pure rules for contours, shading and line of sight on a HeightMap. Contours
 * are in grid cells (0 to cols, 0 to rows), so the caller only has to scale.
 */
const TerrainAnalysis = {
    INTERVALS: [1, 2, 5, 10, 20, 25, 50, 100, 200, 500],
    /** Every fifth line is a thick one with its height on it, as on a paper map. */
    INDEX_EVERY: 5,
    /** Slope bands in degrees. Below the first the ground is left clear. */
    SLOPES: [
        { from: 15, color: [255, 225, 90] },
        { from: 25, color: [255, 150, 50] },
        { from: 35, color: [230, 50, 50] }
    ],

    /** An interval that gives about 12 to 25 lines over the whole height range. */
    autoInterval(min, max) {
        return this.INTERVALS.find(step => (max - min) / step <= 25) || this.INTERVALS.at(-1);
    },

    /**
     * Contour lines in one block of the grid (marching squares).
     * @param {Object} block - {col, row, cols, rows, step}: samples to cover, reading every `step`th one
     * @returns {Map<number, number[]>} level number -> flat list of x1, y1, x2, y2
     */
    contours(map, interval, { col, row, cols, rows, step = 1 }) {
        const lines = new Map();
        const sample = (x, y) => map.data[Math.min(y, map.rows - 1) * map.cols + Math.min(x, map.cols - 1)];
        const lastCol = Math.min(col + cols, map.cols - 1);
        const lastRow = Math.min(row + rows, map.rows - 1);
        for (let y = row; y < lastRow; y += step) {
            for (let x = col; x < lastCol; x += step) {
                const right = Math.min(x + step, map.cols - 1);
                const below = Math.min(y + step, map.rows - 1);
                const a = sample(x, y);
                const b = sample(right, y);
                const c = sample(right, below);
                const d = sample(x, below);
                const low = Math.min(a, b, c, d);
                const high = Math.max(a, b, c, d);
                if (!(high > low)) continue; // flat, or a corner without data
                const from = Math.floor(low / interval) + 1;
                const to = Math.floor(high / interval);
                for (let level = from; level <= to; level++) {
                    this.cellLines(lines, level, level * interval, { x: x + 0.5, y: y + 0.5, right: right + 0.5, below: below + 0.5 }, [a, b, c, d]);
                }
            }
        }
        return lines;
    },

    /** The one or two pieces of a level that cross one cell. A corner at the level counts as above it. */
    cellLines(lines, level, height, { x, y, right, below }, [a, b, c, d]) {
        const points = [];
        const part = (from, to) => (height - from) / (to - from);
        if ((a >= height) !== (b >= height)) points.push(x + (right - x) * part(a, b), y);
        if ((b >= height) !== (c >= height)) points.push(right, y + (below - y) * part(b, c));
        if ((d >= height) !== (c >= height)) points.push(x + (right - x) * part(d, c), below);
        if ((a >= height) !== (d >= height)) points.push(x, y + (below - y) * part(a, d));
        if (points.length < 4) return;
        if (!lines.has(level)) lines.set(level, []);
        const list = lines.get(level);
        if (points.length === 4) {
            list.push(...points);
            return;
        }
        // Two corners up, two down, across from each other. The middle decides which pair joins.
        const [n1, n2, e1, e2, s1, s2, w1, w2] = points;
        const middleUp = (a + b + c + d) / 4 >= height;
        if (middleUp === (a >= height)) list.push(n1, n2, e1, e2, s1, s2, w1, w2);
        else list.push(n1, n2, w1, w2, s1, s2, e1, e2);
    },

    /**
     * Shading as RGBA pixels, one for each sample read.
     * @param {string} mode - 'relief' (light from the north-west) or 'slope' (colour by steepness)
     * @param {number} cell - metres between two samples of the height map
     */
    shade(map, mode, cell, step = 1) {
        const width = Math.ceil(map.cols / step);
        const height = Math.ceil(map.rows / step);
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                const x = col * step;
                const y = row * step;
                const west = Math.max(x - step, 0);
                const east = Math.min(x + step, map.cols - 1);
                const north = Math.max(y - step, 0);
                const south = Math.min(y + step, map.rows - 1);
                // Rise per metre to the east and to the south.
                const dx = (map.data[y * map.cols + east] - map.data[y * map.cols + west]) / ((east - west) * cell);
                const dy = (map.data[south * map.cols + x] - map.data[north * map.cols + x]) / ((south - north) * cell);
                if (!Number.isFinite(dx + dy)) continue;
                pixels.set(mode === 'slope' ? this.slopeColor(dx, dy) : this.reliefColor(dx, dy), (row * width + col) * 4);
            }
        }
        return { width, height, pixels };
    },

    slopeDegrees(dx, dy) {
        return Math.atan(Math.hypot(dx, dy)) * 180 / Math.PI;
    },

    slopeColor(dx, dy) {
        const slope = this.slopeDegrees(dx, dy);
        const band = this.SLOPES.findLast(({ from }) => slope >= from);
        return band ? [...band.color, 255] : [0, 0, 0, 0];
    },

    /** Black in the shade and white in the light, clear on flat ground, so the map stays readable. */
    reliefColor(dx, dy) {
        const light = (Math.SQRT1_2 + (dx + dy) / 2) / Math.sqrt(1 + dx * dx + dy * dy);
        // On flat ground the sun at 45 degrees gives 0.707.
        const difference = light - Math.SQRT1_2;
        return difference < 0
            ? [0, 0, 0, Math.min(-difference * 1.5, 1) * 255]
            : [255, 255, 255, Math.min(difference * 2.2, 1) * 255];
    },

    lookAngle(samples, t, eyeHeight, distance) {
        const sample = samples.find(other => other.t === t);
        return t ? (sample.ground - eyeHeight) / (distance * t) : -Infinity;
    },

    /**
     * Walk from an observer to a target and find what the ground hides.
     * @param {Function} heightAt - ground height for a point
     * @param {number} metres - metres per unit of distance between the points
     * @returns {Object|null} null when an end has no height data. `samples` hold
     *   {t, ground, visible}: visible is whether the ground there can be seen.
     *   `blockedAt` is the crest that hides the target, or null.
     */
    lineOfSight(from, to, { heightAt, metres = 1, eye = 1.7, target = 1.7, steps = 400 }) {
        const start = heightAt(from);
        const end = heightAt(to);
        const distance = Math.hypot(to.x - from.x, to.y - from.y) * metres;
        if (!Number.isFinite(start) || !Number.isFinite(end) || !(distance > 0)) return null;
        const eyeHeight = start + eye;
        const samples = [{ t: 0, ground: start, visible: true }];
        let steepest = -Infinity; // steepest look angle to any ground passed so far
        let crest = 0; // where that ground is
        const targetSlope = (end + target - eyeHeight) / distance;
        for (let step = 1; step <= steps; step++) {
            const t = step / steps;
            const ground = heightAt({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
            if (!Number.isFinite(ground)) {
                samples.push({ t, ground: null, visible: false });
                continue;
            }
            const slope = (ground - eyeHeight) / (distance * t);
            samples.push({ t, ground, visible: slope >= steepest });
            if (step < steps && slope > steepest) crest = t;
            steepest = Math.max(steepest, slope);
        }
        const blockedAt = TerrainAnalysis.lookAngle(samples, crest, eyeHeight, distance) > targetSlope ? crest : null;
        return { distance, start, end, eyeHeight, targetHeight: end + target, visible: blockedAt === null, blockedAt, samples };
    }
};

window.TerrainAnalysis = TerrainAnalysis;
