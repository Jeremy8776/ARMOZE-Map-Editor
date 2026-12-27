/**
 * Texture Encoder
 *
 * Turns RGBA pixels into the .edds texture the game loads: a DDS header, a
 * table of mip sizes, then the mips from smallest to largest, in BC7. This is
 * the layout Workbench writes when it imports a PNG.
 *
 * Invariants:
 * - Only BC7 mode 6 is used (one RGBA line per 4 x 4 block, 16 steps). It suits
 *   flat fills, outlines and text, and keeps fully clear and solid pixels exact.
 * - Clear pixels take the colour of their neighbours. Their own colour is
 *   black, and blending towards it would put a dark edge on every shape.
 * - Sides must be powers of two, so every mip halves exactly.
 */
class TextureEncoder {
    /** @returns {Promise<Uint8Array>} the whole .edds file */
    static async encode(rgba, width, height) {
        if (![width, height].every(side => Number.isInteger(Math.log2(side)))) {
            throw new Error('Texture sides must be powers of two.');
        }
        const mips = [];
        let level = { rgba, width, height };
        for (;;) {
            mips.push(await TextureEncoder.encodeLevel(level));
            if (level.width === 1 && level.height === 1) break;
            level = TextureEncoder.halve(level);
        }
        return TextureEncoder.pack(width, height, mips.reverse());
    }

    /** @param {Uint8Array[]} mips smallest first */
    static pack(width, height, mips) {
        const { HEADER_SIZE } = TextureEncoder;
        const file = new Uint8Array(HEADER_SIZE + mips.reduce((sum, mip) => sum + 8 + mip.length, 0));
        const view = new DataView(file.buffer);
        const text = (at, value) => { for (let i = 0; i < value.length; i++) file[at + i] = value.charCodeAt(i); };
        const number = (at, value) => view.setUint32(at, value, true);
        text(0, 'DDS ');
        number(4, 124);
        number(8, 0x000A1007); // caps, height, width, pixel format, mip count, linear size
        number(12, height);
        number(16, width);
        number(20, mips.at(-1).length);
        number(28, mips.length);
        text(36, 'ENF1');
        number(76, 32);
        number(80, 4); // the format follows in a DX10 header
        text(84, 'DX10');
        number(108, 0x00401008); // texture, complex, mipmap
        number(128, 98); // BC7_UNORM
        number(132, 3); // 2D
        number(140, 1);
        let at = HEADER_SIZE;
        for (const mip of mips) {
            text(at, 'COPY'); // stored without LZ4
            number(at + 4, mip.length);
            at += 8;
        }
        for (const mip of mips) {
            file.set(mip, at);
            at += mip.length;
        }
        return file;
    }

    /** Next mip. Colours count by their opacity, so clear pixels do not darken edges. */
    static halve({ rgba, width, height }) {
        const w = Math.max(1, width >> 1);
        const h = Math.max(1, height >> 1);
        const out = new Uint8ClampedArray(w * h * 4);
        const right = width > 1 ? 4 : 0;
        const down = height > 1 ? width * 4 : 0;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const a = ((y * 2 * width) + x * 2) * 4;
                const b = a + right, c = a + down, d = c + right;
                const alpha = rgba[a + 3] + rgba[b + 3] + rgba[c + 3] + rgba[d + 3];
                if (!alpha) continue;
                const to = (y * w + x) * 4;
                for (let i = 0; i < 3; i++) {
                    out[to + i] = (rgba[a + i] * rgba[a + 3] + rgba[b + i] * rgba[b + 3]
                        + rgba[c + i] * rgba[c + 3] + rgba[d + i] * rgba[d + 3]) / alpha;
                }
                out[to + 3] = alpha / 4;
            }
        }
        return { rgba: out, width: w, height: h };
    }

    /** One mip as BC7 blocks. Lets the window redraw between batches of rows. */
    static async encodeLevel({ rgba, width, height }) {
        const columns = Math.ceil(width / 4);
        const rows = Math.ceil(height / 4);
        const out = new Uint8Array(columns * rows * 16);
        const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height);
        const block = new Float64Array(64);
        let flatPixel = -1;
        const flat = new Uint8Array(16);
        for (let row = 0; row < rows; row++) {
            if (row % TextureEncoder.ROWS_PER_BATCH === TextureEncoder.ROWS_PER_BATCH - 1) {
                await new Promise(resolve => setTimeout(resolve, 0));
            }
            for (let column = 0; column < columns; column++) {
                const first = pixels[row * 4 * width + column * 4];
                let same = true;
                for (let i = 0; i < 16; i++) {
                    const x = Math.min(width - 1, column * 4 + (i & 3));
                    const y = Math.min(height - 1, row * 4 + (i >> 2));
                    const from = y * width + x;
                    if (pixels[from] !== first) same = false;
                    for (let c = 0; c < 4; c++) block[i * 4 + c] = rgba[from * 4 + c];
                }
                const at = (row * columns + column) * 16;
                // Most of an overlay is clear or one colour. Work that block out once.
                if (!same) {
                    TextureEncoder.encodeBlock(block, out, at);
                } else {
                    if (first !== flatPixel) {
                        TextureEncoder.encodeBlock(block, flat, 0);
                        flatPixel = first;
                    }
                    out.set(flat, at);
                }
            }
        }
        return out;
    }

    static fillClearPixels(block) {
        let weight = 0;
        const mean = [0, 0, 0];
        for (let i = 0; i < 64; i += 4) {
            weight += block[i + 3];
            for (let c = 0; c < 3; c++) mean[c] += block[i + c] * block[i + 3];
        }
        if (!weight) return;
        for (let i = 0; i < 64; i += 4) {
            if (block[i + 3]) continue;
            for (let c = 0; c < 3; c++) block[i + c] = mean[c] / weight;
        }
    }

    /** The two ends of the line through the block's colours. */
    static findEnds(block) {
        const mean = [0, 0, 0, 0];
        for (let i = 0; i < 64; i++) mean[i & 3] += block[i] / 16;
        const spread = new Float64Array(16);
        for (let i = 0; i < 64; i += 4) {
            for (let a = 0; a < 4; a++) {
                for (let b = 0; b < 4; b++) spread[a * 4 + b] += (block[i + a] - mean[a]) * (block[i + b] - mean[b]);
            }
        }
        // Start from the widest channel: a fixed start can be at right angles to the line.
        const widest = [0, 1, 2, 3].reduce((best, c) => (spread[c * 5] > spread[best * 5] ? c : best), 0);
        let axis = [0, 1, 2, 3].map(c => spread[widest * 4 + c]);
        for (let step = 0; step < 6; step++) {
            const next = [0, 1, 2, 3].map(a => axis.reduce((sum, value, b) => sum + spread[a * 4 + b] * value, 0));
            const length = Math.hypot(...next);
            if (!length) return [mean, mean];
            axis = next.map(value => value / length);
        }
        let low = Infinity, high = -Infinity;
        for (let i = 0; i < 64; i += 4) {
            let along = 0;
            for (let c = 0; c < 4; c++) along += (block[i + c] - mean[c]) * axis[c];
            low = Math.min(low, along);
            high = Math.max(high, along);
        }
        return [low, high].map(along => mean.map((value, c) => Math.min(255, Math.max(0, value + axis[c] * along))));
    }

    /** Seven bits for each channel and one shared low bit. Clear and solid stay exact. */
    static quantise(end) {
        const tries = [0, 1].map(low => {
            const parts = end.map(value => Math.min(127, Math.max(0, Math.round((value - low) / 2))));
            const values = parts.map(part => part * 2 + low);
            const error = values.reduce((sum, value, c) => sum + (value - end[c]) ** 2 * (c === 3 ? 16 : 1), 0);
            return { low, parts, values, error };
        });
        return tries[1].error < tries[0].error ? tries[1] : tries[0];
    }

    static encodeBlock(block, out, at) {
        TextureEncoder.fillClearPixels(block);
        let [from, to] = TextureEncoder.findEnds(block).map(TextureEncoder.quantise);
        const line = to.values.map((value, c) => value - from.values[c]);
        const lengthSquared = line.reduce((sum, value) => sum + value * value, 0);
        const steps = [];
        for (let i = 0; i < 64; i += 4) {
            let along = 0;
            for (let c = 0; c < 4; c++) along += (block[i + c] - from.values[c]) * line[c];
            steps.push(lengthSquared ? Math.min(15, Math.max(0, Math.round(along / lengthSquared * 15))) : 0);
        }
        // The first step is stored in three bits, so it has to be in the lower half.
        if (steps[0] > 7) {
            [from, to] = [to, from];
            for (let i = 0; i < 16; i++) steps[i] = 15 - steps[i];
        }
        let bit = at * 8;
        const write = (value, count) => {
            for (let i = 0; i < count; i++, bit++) {
                if ((value >> i) & 1) out[bit >> 3] |= 1 << (bit & 7);
            }
        };
        out.fill(0, at, at + 16);
        write(64, 7);
        for (let c = 0; c < 4; c++) {
            write(from.parts[c], 7);
            write(to.parts[c], 7);
        }
        write(from.low, 1);
        write(to.low, 1);
        steps.forEach((step, i) => write(step, i ? 4 : 3));
    }
}

TextureEncoder.HEADER_SIZE = 148;
TextureEncoder.ROWS_PER_BATCH = 64;

window.TextureEncoder = TextureEncoder;
