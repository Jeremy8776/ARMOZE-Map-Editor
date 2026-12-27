/**
 * Map download: saves one catalog map from a response stream.
 *
 * Invariants:
 * - One write at a time. Writes on a file handle that overlap can land in the
 *   wrong place, which gives a file of the right size with a damaged image.
 * - The map appears under its own name only when every byte is on disk.
 */
const fs = require('fs/promises');

async function writeAll(handle, chunk) {
    for (let offset = 0; offset < chunk.length;) {
        offset += (await handle.write(chunk, offset, chunk.length - offset)).bytesWritten;
    }
}

/**
 * @param {AsyncIterable<Buffer>} response
 * @param {string} destPath
 * @param {{total?: number, onProgress?: Function}} options  total: size the server announced, 0 when unknown
 * @returns {Promise<number>} bytes saved
 */
async function saveDownload(response, destPath, { total = 0, onProgress = () => {} } = {}) {
    const tmpPath = `${destPath}.part`;
    let received = 0;
    try {
        const handle = await fs.open(tmpPath, 'w');
        try {
            for await (const chunk of response) {
                await writeAll(handle, chunk);
                received += chunk.length;
                onProgress(received);
            }
        } finally {
            await handle.close();
        }
        if (total && received !== total) throw new Error('The download stopped early. Try again.');
        await fs.rename(tmpPath, destPath);
        return received;
    } catch (error) {
        await fs.unlink(tmpPath).catch(() => {});
        throw error;
    }
}

module.exports = { saveDownload };
