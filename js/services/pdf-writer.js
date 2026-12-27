/**
 * PDF Writer
 *
 * The smallest PDF that does the job: one JPEG picture for each page. It needs
 * no library, and works in the app and in a plain browser.
 *
 * shortcut: page text is part of the picture, so it cannot be searched or
 * copied. Upgrade to real text if users ask for it.
 */
const PdfWriter = {
    /**
     * @param {Object[]} pages - {jpeg: Uint8Array, pixelWidth, pixelHeight, width, height}, page size in points
     * @returns {Uint8Array}
     */
    write(pages, title = '') {
        const encoder = new TextEncoder();
        const parts = [];
        const offsets = [];
        let length = 0;
        const add = (part) => {
            const bytes = typeof part === 'string' ? encoder.encode(part) : part;
            parts.push(bytes);
            length += bytes.length;
        };
        const object = (number, dictionary, stream) => {
            offsets[number] = length;
            add(`${number} 0 obj\n${dictionary}\n`);
            if (stream) {
                add('stream\n');
                add(stream);
                add('\nendstream\n');
            }
            add('endobj\n');
        };

        // The second line has bytes above 127, so tools treat the file as binary.
        add('%PDF-1.4\n');
        add(new Uint8Array([37, 226, 227, 207, 211, 10]));
        const pageNumber = index => 4 + index * 3;
        object(1, '<< /Type /Catalog /Pages 2 0 R >>');
        object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${pageNumber(index)} 0 R`).join(' ')}] >>`);
        object(3, `<< /Title ${this.text(title)} /Producer (ARMOZE) >>`);
        pages.forEach(({ jpeg, pixelWidth, pixelHeight, width, height }, index) => {
            const number = pageNumber(index);
            const content = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /Slide Do Q`);
            object(number, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Slide ${number + 1} 0 R >> >> /Contents ${number + 2} 0 R >>`);
            object(number + 1, `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
            object(number + 2, `<< /Length ${content.length} >>`, content);
        });

        const start = length;
        const count = 4 + pages.length * 3;
        add(`xref\n0 ${count}\n0000000000 65535 f \n`);
        for (let number = 1; number < count; number++) add(`${String(offsets[number]).padStart(10, '0')} 00000 n \n`);
        add(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);

        const file = new Uint8Array(length);
        let position = 0;
        for (const part of parts) {
            file.set(part, position);
            position += part.length;
        }
        return file;
    },

    /** Any text as a UTF-16 hex string, so no character needs escaping. */
    text(value) {
        const hex = Array.from(String(value), char => char.split('').map(unit => unit.charCodeAt(0).toString(16).padStart(4, '0')).join('')).join('');
        return `<feff${hex}>`;
    }
};

window.PdfWriter = PdfWriter;
