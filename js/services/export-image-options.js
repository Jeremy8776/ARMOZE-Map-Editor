/**
 * Export Image Options
 *
 * Pure rules for exported images: how large borders and labels are, and what
 * size the file is.
 *
 * Border widths and font sizes are screen pixels in the editor. An 8192 px map
 * is shown at about a tenth of its size, so drawing the same numbers straight
 * into the image makes them unreadable.
 */
class ExportImageOptions {
    /** @returns {number} map pixels per style pixel */
    static annotationScale(mode, { mapWidth, mapHeight, zoom }) {
        if (mode === 'pixels') return 1;
        if (mode === 'view') return zoom > 0 ? 1 / zoom : 1;
        return Math.max(1, Math.max(mapWidth, mapHeight) / ExportImageOptions.READABLE_LONG_SIDE);
    }

    static nextPowerOf2(size) {
        return 2 ** Math.ceil(Math.log2(Math.max(1, size)));
    }

    static outputSize(width, height, resizeToPow2) {
        return resizeToPow2
            ? { width: ExportImageOptions.nextPowerOf2(width), height: ExportImageOptions.nextPowerOf2(height) }
            : { width, height };
    }

    /** Only the overlay is a texture. Map + Overlay is a picture to share. */
    static defaultPowerOf2(format) {
        return format === 'image';
    }

    static describeSize(width, height, resizeToPow2) {
        const out = ExportImageOptions.outputSize(width, height, resizeToPow2);
        const text = `Image size: ${out.width} × ${out.height} px.`;
        if (out.width === width && out.height === height) return text;
        const stretched = Math.abs(out.width / width - out.height / height) > 0.001;
        return `${text} Resized from ${width} × ${height} px${stretched
            ? ', so shapes look stretched. It still lines up when the texture covers the same area as the map.'
            : '.'}`;
    }
}

/** Longest side, in pixels, at which a full map is normally looked at. */
ExportImageOptions.READABLE_LONG_SIDE = 1200;

window.ExportImageOptions = ExportImageOptions;
