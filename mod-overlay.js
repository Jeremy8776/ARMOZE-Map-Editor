/**
 * Mod overlay: puts the map overlay image and the script that shows it into
 * the addon folder the user picked.
 *
 * The image is stored three ways: the PNG (the source Workbench keeps), the
 * .edds texture the game loads, and the .meta file that gives the texture its
 * resource ID. Writing all three means no import step in Workbench.
 *
 * Invariants:
 * - The GUID of the mod is part of every file name and script name. The game
 *   merges the folders of all loaded mods, and of two files with one path it
 *   uses only the last.
 * - Same rules as mod-target.js: fixed file names, no links out of the addon,
 *   and a file ARMOZE did not write is only replaced after approval.
 * - The PNG carries the stamp. A texture beside a stamped PNG is a build
 *   product and may be replaced. A texture without one belongs to the user.
 * - An existing .meta file is kept, with its ID and import settings, so other
 *   resources that use the image keep working.
 */
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const { assertAddonDirectory, planScript, resolveInside } = require('./mod-target');
const { writeFileSafely } = require('./file-ipc');

const overlayFiles = (modId) => ({
    image: path.join('UI', 'ARMOZE', `ARMOZE_MapOverlay_${modId}.png`),
    texture: path.join('UI', 'ARMOZE', `ARMOZE_MapOverlay_${modId}.edds`),
    meta: path.join('UI', 'ARMOZE', `ARMOZE_MapOverlay_${modId}.edds.meta`),
    script: path.join('Scripts', 'Game', `ARMOZE_MapOverlay_${modId}.c`)
});
const resourcePath = (modId) => `UI/ARMOZE/ARMOZE_MapOverlay_${modId}.edds`;
const IMAGE_ID = '__ARMOZE_IMAGE_ID__'; // both from js/services/overlay-script-template.js
const MOD_ID = '__ARMOZE_MOD_ID__';
const MAX_IMAGE_BYTES = 64 * 1024 * 1024;
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_END_LENGTH = 12; // the empty IEND chunk
const STAMP_KEY = 'ARMOZE\0';
const STAMP_LENGTH = 12 + STAMP_KEY.length + 40;

// Import settings Workbench itself writes for a new PNG.
const PLATFORMS = [
    ['PC', 'DC555BD399D92412'], ['XBOX_ONE', '8F13AE697AE60784'], ['XBOX_SERIES', 'D28E01700D90F52C'],
    ['PS4', 'C6CD3D8752652D2A'], ['PS5', '6248F71B9D7C1E93'], ['HEADLESS', '699C82A6807668A7']
];

const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');

const readIfThere = (file, encoding) => fs.readFile(file, encoding).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
});

function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
        crc ^= byte;
        for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

/** Add a text chunk with the checksum of the image, just before its end. */
function stampImage(png) {
    const end = png.length - PNG_END_LENGTH;
    const body = Buffer.from(`tEXt${STAMP_KEY}${sha1(png)}`, 'latin1');
    const chunk = Buffer.alloc(body.length + 8);
    chunk.writeUInt32BE(body.length - 4, 0);
    body.copy(chunk, 4);
    chunk.writeUInt32BE(crc32(body), chunk.length - 4);
    return Buffer.concat([png.subarray(0, end), chunk, png.subarray(end)]);
}

/** @returns {{stamped: boolean, untouched: boolean}} */
function readImageStamp(png) {
    const end = png.length - PNG_END_LENGTH;
    const start = end - STAMP_LENGTH;
    const text = start > 0 ? png.toString('latin1', start + 4, end - 4) : '';
    if (!text.startsWith(`tEXt${STAMP_KEY}`)) return { stamped: false, untouched: false };
    const original = Buffer.concat([png.subarray(0, start), png.subarray(end)]);
    return { stamped: true, untouched: text.slice(-40) === sha1(original) };
}

function checkImage(data, start, label) {
    const isBytes = data instanceof Uint8Array;
    if (!isBytes || data.length > MAX_IMAGE_BYTES || !Buffer.from(data.subarray(0, start.length)).equals(start)) {
        throw new Error(`The overlay ${label} is missing, damaged or too large.`);
    }
    return Buffer.from(data.buffer, data.byteOffset, data.length);
}

function readModId(gprojText) {
    const guid = /^\s*GUID\s+"([0-9A-Fa-f]{16})"/m.exec(gprojText)?.[1];
    if (!guid) throw new Error('The .gproj file of the mod has no GUID. Open the mod in Workbench once, then try again.');
    return guid.toUpperCase();
}

const newResourceId = (modId) => sha1(`${modId}:${resourcePath(modId)}`).slice(0, 16).toUpperCase();

function buildMeta(id, modId) {
    const platforms = PLATFORMS.map(([name, config]) =>
        `  PNGResourceClass ${name} : "{${config}}Configs/System/ResourceTypes/${name}/TextureUnspecified.conf" {\n  }\n`);
    return `MetaFileClass {\n Name "{${id}}${resourcePath(modId)}"\n Configurations {\n${platforms.join('')} }\n}`;
}

/** Which of the image files belong to the user. */
function findImageConflicts(names, image, texture) {
    const conflict = (key, data, edited) => ({ file: names[key], checksum: sha1(data), edited });
    if (image) {
        const { stamped, untouched } = readImageStamp(image);
        return untouched ? [] : [conflict('image', image, stamped)];
    }
    return texture ? [conflict('texture', texture, false)] : [];
}

/**
 * Write the overlay, or report which existing files need approval first. In
 * that case nothing is written.
 * @param {{png: Uint8Array, texture: Uint8Array, script: string, approved?: Object}} payload
 * @returns {Promise<{sent: boolean, conflicts?: Object[], files?: string[], reload?: boolean}>}
 *          reload: the script changed, so an open Workbench has to compile it
 */
async function sendOverlay(candidate, { png, texture, script, approved = {} } = {}) {
    const newImage = checkImage(png, PNG_START, 'image');
    const newTexture = checkImage(texture, Buffer.from('DDS '), 'texture');
    if (typeof script !== 'string' || !script.includes(IMAGE_ID) || !script.includes(MOD_ID)) throw new Error('The overlay script is missing.');

    const { dir, gproj } = await assertAddonDirectory(candidate);
    const modId = readModId(await fs.readFile(gproj, 'utf8'));
    const names = overlayFiles(modId);
    const files = {};
    for (const [key, relative] of Object.entries(names)) files[key] = await resolveInside(dir, relative);

    const [oldImage, oldTexture, oldMeta] = await Promise.all([
        readIfThere(files.image), readIfThere(files.texture), readIfThere(files.meta, 'utf8')
    ]);
    const oldId = oldMeta === null ? null : /^\s*Name\s+"\{([0-9A-Fa-f]{16})\}/m.exec(oldMeta)?.[1];
    if (oldMeta !== null && !oldId) throw new Error(`${names.meta} is damaged. Delete it, then try again.`);
    const id = oldId || newResourceId(modId);

    const plan = await planScript(dir, names.script, script.replaceAll(IMAGE_ID, id).replaceAll(MOD_ID, modId), approved);
    const conflicts = findImageConflicts(names, oldImage, oldTexture)
        .filter(({ file, checksum }) => approved?.[file] !== checksum)
        .concat(plan.conflict || []);
    if (conflicts.length) return { sent: false, conflicts };

    await fs.mkdir(path.dirname(files.image), { recursive: true });
    await writeFileSafely(files.image, stampImage(newImage));
    // After the PNG: Workbench builds a texture again when its source is newer.
    await writeFileSafely(files.texture, newTexture);
    if (oldMeta === null) await writeFileSafely(files.meta, buildMeta(id, modId));
    if (plan.changed) {
        await fs.mkdir(path.dirname(plan.file), { recursive: true });
        await writeFileSafely(plan.file, plan.content);
    }
    return { sent: true, files: Object.values(names), reload: plan.changed };
}

module.exports = { overlayFiles, readImageStamp, sendOverlay, stampImage };
