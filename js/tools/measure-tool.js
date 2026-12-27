/**
 * Measure Tool
 *
 * Click each point to measure along a path. Clicking the first point again
 * closes it and gives the area. A measurement is a guide on the screen only:
 * it is never saved, and leaves no undo step.
 */
class MeasureTool {
    constructor(canvasCore) {
        this.core = canvasCore;
        this.reset();
    }

    reset() {
        this.drawingPoints = [];
        this.pointer = null;
        this.done = false;
        this.closed = false;
    }

    onDown(mapPos) {
        if (this.done) this.reset();
        const point = this.core.snapToGrid(mapPos);
        const [first] = this.drawingPoints;
        if (this.drawingPoints.length >= 3 && Utils.distance(point, first) < 10 / this.core.zoom) {
            this.closed = true;
            this.done = true;
        } else {
            this.drawingPoints.push(point);
        }
        this.core.requestRender();
    }

    onMove(mapPos) {
        this.pointer = this.core.snapToGrid(mapPos);
        if (this.drawingPoints.length && !this.done) this.core.requestRender();
    }

    onDoubleClick() {
        this.finishShape();
    }

    /** Also called for Enter. The second press of a double-click adds a repeated point. */
    finishShape() {
        if (this.done) return;
        const gap = 3 / this.core.zoom;
        this.drawingPoints = this.drawingPoints
            .filter((point, index, all) => !index || Utils.distance(point, all[index - 1]) > gap);
        if (this.drawingPoints.length < 2) this.reset();
        else this.done = true;
        this.core.requestRender();
    }

    cancel() {
        this.reset();
        this.core.requestRender();
    }

    /** What to draw: the points, with the pointer as the last one until it is finished. */
    get measurement() {
        if (!this.drawingPoints.length) return null;
        const points = this.done || !this.pointer ? this.drawingPoints : [...this.drawingPoints, this.pointer];
        return { points, closed: this.closed };
    }
}

window.MeasureTool = MeasureTool;
