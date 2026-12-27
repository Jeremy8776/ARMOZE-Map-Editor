/** The overlay on the in-game map: texture, script, ownership of the files, and the button. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = (request, ...rest) => (request === 'electron' ? { BrowserWindow: class {} } : originalLoad(request, ...rest));
const { overlayFiles, readImageStamp, sendOverlay, stampImage } = require('../mod-overlay');
Module._load = originalLoad;

const root = path.join(__dirname, '..');
function load(files, globals = {}) {
    const context = { console, setTimeout, ...globals };
    context.window = context;
    vm.createContext(context);
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
    return context;
}
const { TextureEncoder: Encoder } = load(['js/services/texture-encoder.js']);
const { OverlayScriptTemplate: Script } = load(['js/services/overlay-script-template.js']);
const windowsOnly = { skip: process.platform !== 'win32' && 'addon folders are Windows paths' };

/** Independent BC7 mode 6 reader, from the format description. */
function decodeBlock(bytes) {
    let at = 0;
    const read = (count) => {
        let value = 0;
        for (let i = 0; i < count; i++, at++) value |= ((bytes[at >> 3] >> (at & 7)) & 1) << i;
        return value;
    };
    assert.equal(read(7), 64, 'mode 6');
    const ends = [[], []];
    for (let c = 0; c < 4; c++) for (const end of ends) end.push(read(7));
    for (const end of ends) {
        const low = read(1);
        end.forEach((value, c) => { end[c] = value * 2 + low; });
    }
    const weights = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
    return Array.from({ length: 16 }, (_, i) => {
        const weight = weights[read(i ? 4 : 3)];
        return ends[0].map((value, c) => ((64 - weight) * value + weight * ends[1][c] + 32) >> 6);
    });
}
function roundTrip(pixels) {
    const out = new Uint8Array(16);
    Encoder.encodeBlock(Float64Array.from(pixels.flat()), out, 0);
    return decodeBlock(out);
}

test('clear and solid pixels come back exactly', () => {
    assert.deepEqual(roundTrip(Array(16).fill([0, 0, 0, 0])), Array(16).fill([0, 0, 0, 0]));
    assert.deepEqual(roundTrip(Array(16).fill([255, 255, 255, 255])), Array(16).fill([255, 255, 255, 255]));
    for (const pixel of roundTrip(Array(16).fill([200, 30, 90, 110]))) {
        [200, 30, 90, 110].forEach((value, c) => assert.ok(Math.abs(pixel[c] - value) <= 1));
    }
});

test('the edge of a shape keeps its colour while it fades out', () => {
    const edge = Array.from({ length: 16 }, (_, i) => [[0, 0, 0, 0], [255, 0, 0, 80], [255, 0, 0, 180], [255, 0, 0, 255]][i & 3]);
    roundTrip(edge).forEach((pixel, i) => {
        assert.ok(Math.abs(pixel[3] - edge[i][3]) <= 9, `opacity ${pixel[3]} for ${edge[i][3]}`);
        assert.ok(pixel[0] >= 253 && pixel[1] <= 2, 'no dark edge, also where it is clear');
    });
    // Two solid colours, with the far one first, so the ends have to swap.
    const split = Array.from({ length: 16 }, (_, i) => (i < 8 ? [250, 250, 250, 255] : [10, 10, 10, 255]));
    roundTrip(split).forEach((pixel, i) => assert.ok(Math.abs(pixel[0] - split[i][0]) <= 1));
});

test('a texture has every mip, smallest first, in the layout of Workbench', async () => {
    const width = 16, height = 8;
    const file = Buffer.from(await Encoder.encode(new Uint8ClampedArray(width * height * 4).fill(255), width, height));
    assert.equal(file.toString('latin1', 0, 4), 'DDS ');
    assert.deepEqual([file.readUInt32LE(12), file.readUInt32LE(16), file.readUInt32LE(28), file.readUInt32LE(128)], [height, width, 5, 98]);
    const sizes = [0, 1, 2, 3, 4].map(i => {
        assert.equal(file.toString('latin1', 148 + i * 8, 152 + i * 8), 'COPY');
        return file.readUInt32LE(152 + i * 8);
    });
    assert.deepEqual(sizes, [16, 16, 16, 32, 128]);
    assert.equal(file.length, 148 + 40 + 208);
    assert.deepEqual(decodeBlock(file.subarray(188, 204))[0], [255, 255, 255, 255]);
    await assert.rejects(Encoder.encode(new Uint8ClampedArray(12 * 4), 12, 1), /powers of two/);
});

test('smaller mips do not mix in the black of clear pixels', () => {
    const { rgba, width, height } = Encoder.halve({ rgba: Uint8ClampedArray.from([200, 100, 0, 255, 0, 0, 0, 0]), width: 2, height: 1 });
    assert.deepEqual([width, height, ...rgba], [1, 1, 200, 100, 0, 128]);
});

test('the script covers the world area of the whole map', () => {
    const coordinateSystem = { mapToWorld: ({ x, y }) => ({ x: 100 + x * 2, z: -50 + (500 - y) * 2 }) };
    const bounds = Script.boundsOf(coordinateSystem, 1000, 500);
    assert.deepEqual({ ...bounds }, { west: 100, south: -50, east: 2100, north: 950 });
    const text = Script.build(bounds);
    assert.match(text, /ARMOZE_OVERLAY_WEST_\w+ = 100\.000;[\s\S]*SOUTH_\w+ = -50\.000;[\s\S]*EAST_\w+ = 2100\.000;[\s\S]*NORTH_\w+ = 950\.000;/);
    assert.ok(text.includes(Script.IMAGE_ID) && !text.includes('BOUNDS*/'));
    assert.throws(() => Script.build({ ...bounds, east: NaN }), /no world position/);
});

const GPROJ = 'GameProject {\n ID "Demo"\n GUID "6A0000000000A011"\n}';
const OVERLAY_FILES = overlayFiles('6A0000000000A011');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const DDS = Buffer.from('DDS texture');
const payload = (extra = {}) => ({ png: new Uint8Array(PNG), texture: new Uint8Array(DDS), script: Script.build({ west: 0, south: 0, east: 10, north: 10 }), ...extra });

function tempAddon(t, files = {}) {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'armoze-overlay-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [name, content] of Object.entries({ 'addon.gproj': GPROJ, ...files })) {
        fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        fs.writeFileSync(path.join(dir, name), content);
    }
    return dir;
}
const read = (dir, key) => fs.readFileSync(path.join(dir, OVERLAY_FILES[key]));

test('the image stamp shows an edit and nothing else', () => {
    const stamped = stampImage(PNG);
    assert.deepEqual(readImageStamp(stamped), { stamped: true, untouched: true });
    assert.deepEqual(readImageStamp(PNG), { stamped: false, untouched: false });
    assert.deepEqual(readImageStamp(Buffer.from('x')), { stamped: false, untouched: false });
    stamped[50] ^= 1;
    assert.deepEqual(readImageStamp(stamped), { stamped: true, untouched: false });
});

test('pushing writes one linked set of files, and again replaces only what changed', windowsOnly, async (t) => {
    const dir = tempAddon(t);
    const first = await sendOverlay(dir, payload());
    assert.deepEqual([first.sent, first.reload], [true, true]);
    const id = /"\{([0-9A-F]{16})\}UI\/ARMOZE\/ARMOZE_MapOverlay_\w+\.edds"/;
    const inMeta = id.exec(read(dir, 'meta').toString())[1];
    assert.equal(id.exec(read(dir, 'script').toString())[1], inMeta, 'the script loads the image by its ID');
    assert.ok(read(dir, 'texture').equals(DDS));

    const meta = read(dir, 'meta').toString().replace('TextureUnspecified', 'TextureUI');
    fs.writeFileSync(path.join(dir, OVERLAY_FILES.meta), meta);
    const again = await sendOverlay(dir, payload({ texture: new Uint8Array(Buffer.from('DDS other')) }));
    assert.deepEqual([again.sent, again.reload], [true, false]);
    assert.equal(read(dir, 'texture').toString(), 'DDS other');
    assert.equal(read(dir, 'meta').toString(), meta, 'import settings of the user are kept');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'UI', 'ARMOZE')).length, 3, 'no temporary files left');

    const other = tempAddon(t, { 'addon.gproj': GPROJ.replace('A011', 'A012') });
    await sendOverlay(other, payload());
    const theirs = overlayFiles('6A0000000000A012');
    assert.notEqual(id.exec(fs.readFileSync(path.join(other, theirs.meta), 'utf8'))[1], inMeta, 'each mod has its own ID');

    // The game merges the folders of all loaded mods, and both scripts change one class.
    assert.deepEqual(Object.values(theirs).filter(file => Object.values(OVERLAY_FILES).includes(file)), []);
    const added = text => [...text.matchAll(/^\tprotected (?:static const )?\w+ (\w+)/gm)].map(match => match[1]);
    const [ours, their] = [read(dir, 'script').toString(), fs.readFileSync(path.join(other, theirs.script), 'utf8')].map(added);
    assert.equal(ours.length, 9);
    assert.deepEqual(ours.filter(name => their.includes(name)), []);
});

test('an image that is not ours is kept until that exact content is approved', windowsOnly, async (t) => {
    const dir = tempAddon(t, { [OVERLAY_FILES.image]: PNG });
    const asked = await sendOverlay(dir, payload());
    assert.deepEqual([asked.sent, asked.conflicts.map(c => [c.file, c.edited])], [false, [[OVERLAY_FILES.image, false]]]);
    assert.equal(fs.existsSync(path.join(dir, OVERLAY_FILES.script)), false, 'nothing is written while a question is open');
    const approved = { [OVERLAY_FILES.image]: asked.conflicts[0].checksum };
    fs.appendFileSync(path.join(dir, OVERLAY_FILES.image), 'x');
    assert.equal((await sendOverlay(dir, payload({ approved }))).sent, false, 'the approval was for other content');
    fs.writeFileSync(path.join(dir, OVERLAY_FILES.image), PNG);
    assert.equal((await sendOverlay(dir, payload({ approved }))).sent, true);

    fs.appendFileSync(path.join(dir, OVERLAY_FILES.script), '// mine');
    assert.deepEqual((await sendOverlay(dir, payload())).conflicts.map(c => [c.file, c.edited]), [[OVERLAY_FILES.script, true]]);
    const lone = tempAddon(t, { [OVERLAY_FILES.texture]: 'DDS mine' });
    assert.deepEqual((await sendOverlay(lone, payload())).conflicts.map(c => c.file), [OVERLAY_FILES.texture]);
});

test('damaged data, a folder without an ID and links out are refused', windowsOnly, async (t) => {
    const dir = tempAddon(t);
    await assert.rejects(sendOverlay(dir, payload({ png: new Uint8Array(20) })), /overlay image is missing/);
    await assert.rejects(sendOverlay(dir, payload({ texture: 'DDS ' })), /overlay texture is missing/);
    await assert.rejects(sendOverlay(dir, payload({ script: 'class Other {}' })), /script is missing/);
    await assert.rejects(sendOverlay(tempAddon(t, { 'addon.gproj': 'GameProject {}' }), payload()), /no GUID/);
    await assert.rejects(sendOverlay(tempAddon(t, { [OVERLAY_FILES.meta]: 'junk' }), payload()), /is damaged/);
    const outside = tempAddon(t);
    fs.symlinkSync(outside, path.join(dir, 'UI'), 'junction');
    await assert.rejects(sendOverlay(dir, payload()), /outside the addon/);
    assert.deepEqual(fs.readdirSync(outside), ['addon.gproj']);
});

function createUI({ exportOpen = false, confirm = true, results }) {
    const context = load(['js/services/export-image-options.js', 'js/ui/mod-export-ui.js', 'js/ui/mod-overlay-ui.js']);
    const seen = { sent: 0, said: [], inputs: 0, hidden: 0 };
    const app = {
        elements: { exportModal: { classList: { contains: () => exportOpen } } },
        exportDialogUI: { applyCoordinateInputs: () => { seen.inputs++; return true; }, confirmCoordinates: async () => confirm, hide: () => { seen.hidden++; } },
        exportHandler: { isEmpty: format => { assert.equal(format, 'image'); return false; } },
        notificationService: { showToast: text => seen.said.push(text), showAlert: async text => seen.said.push(text), showConfirm: async () => false }
    };
    const api = { sendOverlayToMod: async () => { seen.sent++; return results.shift(); } };
    app.modExportUI = Object.assign(new context.ModExportUI(app, api), { dir: 'C:\\mod', sendButton: {} });
    const ui = new context.ModOverlayUI(app, api);
    ui.build = async () => ({});
    return { ui, seen, context };
}

test('one press sends, and says when Workbench has to reload the script', async () => {
    const { ui, seen } = createUI({ results: [{ ok: true, sent: true, reload: true }, { ok: true, sent: true, reload: false }] });
    await ui.push();
    assert.match(seen.said.at(-1), /Reload Scripts/);
    await ui.push();
    assert.match(seen.said.at(-1), /Overlay replaced/);
    assert.deepEqual([seen.sent, seen.inputs], [2, 0], 'closed window: its fields are not read');
});

test('nothing is sent without a calibration the user accepts, or over a file they keep', async () => {
    const refused = createUI({ confirm: false, results: [] });
    await refused.ui.push();
    assert.equal(refused.seen.sent, 0);
    const kept = createUI({ exportOpen: true, results: [{ ok: true, sent: false, conflicts: [{ file: 'a.png', checksum: 'x', edited: false }] }] });
    await kept.ui.push();
    assert.deepEqual([kept.seen.sent, kept.seen.inputs, kept.seen.hidden], [1, 1, 0]);
});

test('the texture is a power of two between 2048 and 4096', () => {
    const { ModOverlayUI } = createUI({ results: [] }).context;
    assert.deepEqual({ ...ModOverlayUI.textureSize(900, 3000) }, { width: 2048, height: 4096 });
    assert.deepEqual({ ...ModOverlayUI.textureSize(12800, 10000) }, { width: 4096, height: 4096 });
});
