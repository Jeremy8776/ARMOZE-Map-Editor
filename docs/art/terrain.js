/**
 * Draws the made-up terrain behind the README pictures. Runs inside the editor
 * page. No real or game map is used, and the same seed always gives the same map.
 *
 * Positions are pixels of a 6016 x 6016 map, to match scenes.js.
 */
window.ArtTerrain = {
    SIZE: 6016,

    /** A repeatable random number, 0 to 1, for one grid point. */
    hash(x, y, seed) {
        let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    },

    noise(x, y, seed) {
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
        const u = ease(x - x0);
        const v = ease(y - y0);
        const top = this.hash(x0, y0, seed) * (1 - u) + this.hash(x0 + 1, y0, seed) * u;
        const low = this.hash(x0, y0 + 1, seed) * (1 - u) + this.hash(x0 + 1, y0 + 1, seed) * u;
        return top * (1 - v) + low * v;
    },

    layers(x, y, seed, count) {
        let sum = 0;
        let weight = 0.5;
        for (let i = 0; i < count; i++) {
            sum += weight * this.noise(x * 2 ** i, y * 2 ** i, seed + i);
            weight /= 2;
        }
        return sum;
    },

    /** Woods, with one always under the objective in scenes.js. */
    isWood(x, y) {
        const hill = Math.exp(-(((x - 3080) / 380) ** 2 + ((y - 2290) / 230) ** 2));
        return this.layers(x / 620, y / 620, 40, 4) + hill * 0.35 > 0.565;
    },

    /** Relief shading at a third of the size, then scaled up. */
    relief() {
        const size = Math.ceil(this.SIZE / 3);
        const heights = new Float32Array(size * size);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) heights[y * size + x] = this.layers(x / 260, y / 260, 7, 6) * 150;
        }
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        const image = context.createImageData(size, size);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const at = y * size + x;
                const east = heights[y * size + Math.min(size - 1, x + 1)] - heights[at];
                const south = heights[Math.min(size - 1, y + 1) * size + x] - heights[at];
                const light = Math.max(120, Math.min(255, 238 + (east + south) * 75));
                image.data.set([light, light, light, 255], at * 4);
            }
        }
        context.putImageData(image, 0, 0);
        return canvas;
    },

    draw() {
        const { SIZE } = this;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = SIZE;
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(this.relief(), 0, 0, SIZE, SIZE);

        context.fillStyle = 'rgba(70, 130, 70, 0.75)';
        const step = 11;
        for (let row = 0; row < SIZE / step; row++) {
            for (let column = 0; column < SIZE / step; column++) {
                const x = (column + this.hash(column, row, 90)) * step;
                const y = (row + this.hash(column, row, 91)) * step;
                if (this.isWood(x, y)) context.fillRect(x, y, 5, 5);
            }
        }

        const line = (points, colour, width) => {
            context.beginPath();
            context.moveTo(...points[0]);
            for (let i = 1; i < points.length - 1; i++) {
                const [x, y] = points[i];
                context.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2);
            }
            context.lineTo(...points[points.length - 1]);
            context.strokeStyle = colour;
            context.lineWidth = width;
            context.stroke();
        };
        const river = [[0, 3420], [700, 3250], [1300, 3480], [2050, 3330], [2700, 2820], [3500, 2760], [4200, 2950], [4900, 2700], [6016, 2880]];
        line(river, '#8fa9b8', 34);
        line(river, '#c9dbe5', 24);
        for (const road of [
            [[0, 1500], [900, 1650], [1700, 1400], [2500, 1650], [3600, 1500], [4400, 1720], [6016, 1450]],
            [[1500, 6016], [1650, 4700], [1500, 3300], [1900, 2500], [1750, 1500], [2000, 0]],
            [[4500, 6016], [4300, 4600], [3900, 3400], [4000, 2300], [4500, 1300], [4400, 0]],
            [[1600, 4600], [2700, 4350], [3500, 4500], [4300, 4300], [6016, 4500]]
        ]) {
            line(road, '#8b8b8b', 20);
            line(road, '#ffffff', 12);
        }
        return canvas.toDataURL('image/jpeg', 0.92);
    }
};
