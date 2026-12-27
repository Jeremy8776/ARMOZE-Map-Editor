/**
 * Sight Tool
 *
 * Click where someone stands, then what they look at. The line is green where
 * the ground can be seen and red where it is hidden, with a side view of the
 * ground. Like a measurement, it is never saved. Heights come from the ground
 * only: trees and buildings are not in a height map.
 */
class SightTool {
    /** @param {Function} check - (from, to) => line of sight, or null without height data */
    constructor(canvasCore, check) {
        this.core = canvasCore;
        this.check = check;
        this.reset();
    }

    reset() {
        this.from = null;
        this.to = null;
        this.done = false;
    }

    onDown(mapPos) {
        if (this.done) this.reset();
        if (!this.from) {
            this.from = mapPos;
        } else if (Utils.distance(this.from, mapPos) > 3 / this.core.zoom) {
            this.to = mapPos;
            this.done = true;
        }
        this.core.requestRender();
    }

    onMove(mapPos) {
        if (!this.from || this.done) return;
        this.to = mapPos;
        this.core.requestRender();
    }

    cancel() {
        this.reset();
        this.core.requestRender();
    }

    get sight() {
        if (!this.from) return null;
        const { from, to } = this;
        return { from, to, result: to ? this.check(from, to) : null };
    }
}

window.SightTool = SightTool;
