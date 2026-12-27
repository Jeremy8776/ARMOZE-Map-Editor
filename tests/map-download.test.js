/** Catalog map downloads: every byte in its place, or no map at all. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { saveDownload } = require('../map-download');

function tempFile(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'armoze-map-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return path.join(dir, 'map.png');
}
async function* stream(chunks, error) {
    yield* chunks;
    if (error) throw error;
}
const chunks = Array.from({ length: 50 }, (_, index) => Buffer.alloc(1000 + index, index));
const whole = Buffer.concat(chunks);

test('writes never overlap, also when the disk is slow or writes a part', async (t) => {
    const file = tempFile(t);
    const open = fsp.open;
    let active = 0;
    t.mock.method(fsp, 'open', async (...args) => {
        const handle = await open(...args);
        const write = handle.write.bind(handle);
        handle.write = async (data, offset, length) => {
            assert.equal(++active, 1, 'one write at a time');
            await new Promise(resolve => setImmediate(resolve));
            const result = await write(data, offset, Math.min(length, 700));
            active--;
            return result;
        };
        return handle;
    });
    const progress = [];
    assert.equal(await saveDownload(stream(chunks), file, { total: whole.length, onProgress: value => progress.push(value) }), whole.length);
    assert.ok(fs.readFileSync(file).equals(whole));
    assert.equal(progress.at(-1), whole.length);
});

test('a download that breaks or stops early leaves the old map and no part file', async (t) => {
    const file = tempFile(t);
    fs.writeFileSync(file, 'old');
    await assert.rejects(saveDownload(stream(chunks, new Error('cut')), file), /cut/);
    await assert.rejects(saveDownload(stream(chunks), file, { total: whole.length + 1 }), /stopped early/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'old');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['map.png']);
});
