/**
 * Height Map
 *
 * A grid of terrain heights in metres, and the readers for the two formats
 * the World Editor exports: ESRI ASC and 16-bit PNG.
 *
 * Invariants:
 * - Row 0 is the north edge, like the map image. A cell with no data is NaN.
 * - A sample stands for the middle of its cell, so the grid covers exactly
 *   `cols` × `rows` cells.
 * - Files are untrusted: sizes are checked before memory is taken.
 */
class HeightMap {
    /** Larger grids are thinned out to this many samples a side. */
    static get MAX_SIDE() { return 4096; }
    static get MAX_SOURCE_SIDE() { return 16384; }

    /** @param {Object|null} world - {x, z, cell}: south-west corner and cell size in metres, when the file says so */
    constructor(cols, rows, data, world = null) {
        this.cols = cols;
        this.rows = rows;
        this.data = data;
        this.world = world;
        this.measure();
    }

    measure() {
        let min = Infinity;
        let max = -Infinity;
        for (const value of this.data) {
            if (value < min) min = value;
            if (value > max) max = value;
        }
        if (min > max) throw new Error('The height map has no heights in it.');
        this.min = min;
        this.max = max;
    }

    /** Height at a place in the grid: u and v run from 0 to 1, from the north-west corner. NaN outside. */
    heightAt(u, v) {
        if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return NaN;
        const x = Math.min(Math.max(u * this.cols - 0.5, 0), this.cols - 1);
        const y = Math.min(Math.max(v * this.rows - 0.5, 0), this.rows - 1);
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const x1 = Math.min(x0 + 1, this.cols - 1);
        const y1 = Math.min(y0 + 1, this.rows - 1);
        const at = (col, row) => this.data[row * this.cols + col];
        const north = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * (x - x0);
        const south = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * (x - x0);
        return north + (south - north) * (y - y0);
    }

    /** Spread the heights over a new range. A PNG only holds relative heights. */
    withRange(low, high) {
        if (!Number.isFinite(low) || !Number.isFinite(high) || low >= high) {
            throw new Error('The highest point must be above the lowest point.');
        }
        const factor = this.max > this.min ? (high - low) / (this.max - this.min) : 0;
        return new HeightMap(this.cols, this.rows, this.data.map(value => low + (value - this.min) * factor), this.world);
    }

    static checkSize(cols, rows) {
        const usable = [cols, rows].every(side => Number.isInteger(side) && side >= 2 && side <= HeightMap.MAX_SOURCE_SIDE);
        if (!usable) throw new Error(`The height map must be between 2 and ${HeightMap.MAX_SOURCE_SIDE} samples a side.`);
    }

    /** Make a map from samples read by `read(index)`, thinned out when the grid is very large. */
    static build(cols, rows, read, world = null) {
        const step = Math.ceil(Math.max(cols, rows) / HeightMap.MAX_SIDE);
        const outCols = Math.floor(cols / step);
        const outRows = Math.floor(rows / step);
        const data = new Float32Array(outCols * outRows);
        for (let row = 0; row < outRows; row++) {
            const from = Math.min(Math.floor((row + 0.5) * rows / outRows), rows - 1) * cols;
            for (let col = 0; col < outCols; col++) {
                data[row * outCols + col] = read(from + Math.min(Math.floor((col + 0.5) * cols / outCols), cols - 1));
            }
        }
        return new HeightMap(outCols, outRows, data, world && { ...world, width: cols * world.cell, depth: rows * world.cell });
    }

    /** @returns {Promise<{map: HeightMap, relative: boolean}>} relative: the heights are not metres yet */
    static async parse(name, buffer) {
        const bytes = new Uint8Array(buffer);
        if (bytes[0] === 0x89 && bytes[1] === 0x50) return { map: await HeightMap.parsePng(bytes), relative: true };
        if (/\.asc$/i.test(name)) return { map: HeightMap.parseAsc(bytes), relative: false };
        throw new Error('Choose a height map exported from the World Editor: an .asc file or a 16-bit .png file.');
    }

    // ==================== ESRI ASC ====================

    /** Reads bytes, not text: a large terrain is more text than one string should hold. */
    static parseAsc(bytes) {
        let position = 0;
        const next = () => {
            while (position < bytes.length && bytes[position] <= 32) position++;
            const from = position;
            while (position < bytes.length && bytes[position] > 32) position++;
            return from === position ? null : [from, position];
        };
        const text = ([from, to]) => String.fromCharCode(...bytes.subarray(from, Math.min(to, from + 64)));

        const header = {};
        for (;;) {
            const back = position;
            const key = next();
            if (!key || !/^[a-z]/i.test(text(key)) || /^nan$/i.test(text(key))) { position = back; break; }
            const value = next();
            header[text(key).toLowerCase()] = value ? Number(text(value).replace(',', '.')) : NaN;
        }
        const { ncols, nrows, cellsize } = header;
        HeightMap.checkSize(ncols, nrows);
        const noData = header.nodata_value ?? -9999;

        // The header decides how much memory is reserved, so check it against the file:
        // each height takes at least one digit and one space.
        const most = Math.ceil((bytes.length - position) / 2);
        if (most < ncols * nrows) throw new Error(`The height map stops early: at most ${most} of ${ncols * nrows} heights are there.`);
        const values = new Float32Array(ncols * nrows);
        for (let index = 0; index < values.length; index++) {
            const token = next();
            if (!token) throw new Error(`The height map stops early: ${index} of ${values.length} heights are there.`);
            const value = HeightMap.readNumber(bytes, token[0], token[1]);
            values[index] = value === noData ? NaN : value;
        }

        const corner = (edge, middle) => (Number.isFinite(header[edge]) ? header[edge] : header[middle] - cellsize / 2);
        const world = { x: corner('xllcorner', 'xllcenter'), z: corner('yllcorner', 'yllcenter'), cell: cellsize };
        const placed = world.cell > 0 && Number.isFinite(world.x) && Number.isFinite(world.z);
        return HeightMap.build(ncols, nrows, index => values[index], placed ? world : null);
    }

    /** Plain decimals are read here because Number() on millions of strings is slow. */
    static readNumber(bytes, from, to) {
        let value = 0;
        let divide = 0;
        let position = from;
        const negative = bytes[from] === 45;
        if (negative || bytes[from] === 43) position++;
        for (; position < to; position++) {
            const digit = bytes[position] - 48;
            if (digit >= 0 && digit <= 9) {
                value = value * 10 + digit;
                divide *= 10;
            } else if ((bytes[position] === 46 || bytes[position] === 44) && !divide) {
                divide = 1;
            } else {
                return Number(String.fromCharCode(...bytes.subarray(from, Math.min(to, from + 64)))); // 1e-5, nan
            }
        }
        if (divide) value /= divide;
        return negative ? -value : value;
    }

    // ==================== PNG ====================

    /** The browser's own decoder drops to 8 bits, which turns slopes into steps. */
    static async parsePng(bytes) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const chunks = [];
        let header = null;
        for (let position = 8; position + 12 <= bytes.length;) {
            const length = view.getUint32(position);
            const type = String.fromCharCode(...bytes.subarray(position + 4, position + 8));
            const start = position + 8;
            if (start + length > bytes.length) throw new Error('The PNG file is incomplete.');
            if (type === 'IHDR') {
                header = { cols: view.getUint32(start), rows: view.getUint32(start + 4), depth: bytes[start + 8], color: bytes[start + 9], interlace: bytes[start + 12] };
            } else if (type === 'IDAT') {
                chunks.push(bytes.subarray(start, start + length));
            } else if (type === 'IEND') break;
            position = start + length + 4;
        }
        const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[header?.color];
        if (!header || !channels || header.depth !== 16) {
            throw new Error('This PNG does not have 16 bits per sample. Export the height map from the World Editor as a 16-bit PNG or as ASC.');
        }
        if (header.interlace) throw new Error('Interlaced PNG files are not supported. Save the height map without interlacing.');
        const { cols, rows } = header;
        HeightMap.checkSize(cols, rows);

        const pixel = channels * 2;
        const stride = cols * pixel;
        const raw = await HeightMap.inflate(chunks, (stride + 1) * rows);
        HeightMap.unfilter(raw, rows, stride, pixel);
        return HeightMap.build(cols, rows, index => {
            const at = Math.floor(index / cols) * (stride + 1) + 1 + (index % cols) * pixel;
            return raw[at] * 256 + raw[at + 1];
        });
    }

    static async inflate(chunks, size) {
        const out = new Uint8Array(size);
        const reader = new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
        let filled = 0;
        try {
            while (filled < size) {
                const { done, value } = await reader.read();
                if (done) break;
                out.set(value.subarray(0, size - filled), filled);
                filled += value.length;
            }
        } catch {
            throw new Error('The PNG file is damaged.');
        } finally {
            reader.cancel().catch(() => {});
        }
        if (filled < size) throw new Error('The PNG file is incomplete.');
        return out;
    }

    /** Undo the PNG row filters in place. */
    static unfilter(raw, rows, stride, pixel) {
        for (let row = 0; row < rows; row++) {
            const start = row * (stride + 1) + 1;
            const filter = raw[start - 1];
            if (filter > 4) throw new Error('The PNG file is damaged.');
            if (!filter) continue;
            const above = start - stride - 1;
            for (let index = 0; index < stride; index++) {
                const left = index >= pixel ? raw[start + index - pixel] : 0;
                const up = row ? raw[above + index] : 0;
                let add = left;
                if (filter === 2) add = up;
                else if (filter === 3) add = (left + up) >> 1;
                else if (filter === 4) {
                    const corner = row && index >= pixel ? raw[above + index - pixel] : 0;
                    const toLeft = Math.abs(up - corner);
                    const toUp = Math.abs(left - corner);
                    const toCorner = Math.abs(left + up - 2 * corner);
                    add = toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
                }
                raw[start + index] += add; // wraps at 256, as the format needs
            }
        }
    }
}

window.HeightMap = HeightMap;
