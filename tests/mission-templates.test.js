/** Mission templates: fair layouts, sizes, and staying on the map. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const context = { console };
context.window = context;
vm.createContext(context);
for (const file of [
    'js/utils.js', 'js/zones/range-rings.js', 'js/zones/marker-catalog.js', 'js/services/project-sanitizer.js', 'js/services/mission-templates.js'
]) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
const { MissionTemplates, MarkerCatalog, ProjectSanitizer } = context;
const plain = value => JSON.parse(JSON.stringify(value));
const map = { width: 2000, height: 2000 };
const place = { centre: { x: 1000, y: 1000 }, map, scale: 2 };
const build = (type, change = {}, where = place, random = undefined) =>
    MissionTemplates.build(type, { ...MissionTemplates.defaults(type, 4000), ...change }, where, random);
const named = (plan, name) => plan.parts.find(({ fields }) => fields.name === name).fields;
const near = (a, b) => Math.abs(a - b) < 0.001;

test('the starting values of every template can be used, on small and large maps', () => {
    for (const type of Object.keys(MissionTemplates.TYPES)) {
        for (const side of [200, 4000, 12800]) {
            const plan = MissionTemplates.build(type, MissionTemplates.defaults(type, side), { centre: { x: 0, y: 0 }, map: { width: side, height: side }, scale: 1 });
            assert.equal(plan.fits, true, `${type} on ${side} m`);
            for (const { shape, fields } of plan.parts) {
                // Nothing is lost or changed when the project is saved and opened again.
                const saved = ProjectSanitizer.zone({ id: 'a', shape, ...plain(fields) });
                for (const key of ['cx', 'cy', 'radius', 'markerType', 'prefab', 'color']) assert.equal(saved[key], fields[key]);
                const radius = fields.radius || 0;
                assert.ok(fields.cx - radius >= -0.001 && fields.cx + radius <= side + 0.001 && fields.cy - radius >= -0.001 && fields.cy + radius <= side + 0.001);
            }
        }
    }
});

test('every prefab a template uses is one that was checked in the game', () => {
    const known = Object.values(MarkerCatalog.TYPES).flatMap(({ prefabs }) => prefabs);
    const used = ['conflict', 'hold'].flatMap(type => build(type, type === 'hold' ? { teams: 3 } : {}).parts)
        .filter(({ shape }) => shape === 'marker').map(({ fields }) => fields.prefab);
    assert.ok(used.length > 8 && used.every(prefab => known.includes(prefab)));
});

test('Conflict puts the bases at the set distance and treats both sides alike', () => {
    for (const points of [1, 4, 5]) {
        const plan = build('conflict', { span: 2000, points, bearing: 90 });
        const us = named(plan, 'US Base');
        const ussr = named(plan, 'USSR Base');
        assert.ok(near(ussr.cx - us.cx, 1000) && near(ussr.cy, us.cy));
        const distances = base => plan.parts.filter(({ fields }) => /^Point .$/.test(fields.name))
            .map(({ fields }) => Math.round(Math.hypot(fields.cx - base.cx, fields.cy - base.cy))).sort((a, b) => a - b);
        assert.equal(distances(us).length, points);
        assert.deepEqual(plain(distances(us)), plain(distances(ussr)));
    }
});

test('capture and hold starts every team at the same distance', () => {
    const plan = build('hold', { teams: 3 });
    const hold = named(plan, 'Hold Area');
    const away = ['US', 'USSR', 'FIA'].map(name => named(plan, `${name} Base`)).map(({ cx, cy }) => Math.hypot(cx - hold.cx, cy - hold.cy));
    assert.ok(away.every(distance => near(distance, away[0])));
});

test('each circle of a shrinking area is inside the last, also when the centre moves', () => {
    let seed = 1;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let run = 0; run < 20; run++) {
        const circles = build('shrink', { span: 3000, last: 100, phases: 6, drift: 100 }, place, random).parts.map(({ fields }) => fields);
        assert.ok(near(circles[0].radius, 750) && near(circles[5].radius, 25));
        circles.slice(1).forEach((circle, index) => {
            const outer = circles[index];
            assert.ok(Math.hypot(circle.cx - outer.cx, circle.cy - outer.cy) + circle.radius <= outer.radius + 0.001);
        });
    }
});

test('a layout moves to stay on the map, and says when it cannot', () => {
    const corner = build('shrink', { span: 1000 }, { ...place, centre: { x: 0, y: 2000 } });
    assert.deepEqual(plain([corner.fits, corner.parts[0].fields.cx, corner.parts[0].fields.cy]), [true, 250, 1750]);
    const large = build('shrink', { span: 9000 });
    assert.deepEqual(plain([large.fits, large.parts[0].fields.cx]), [false, 1000]);
});

test('values that make no sense are refused with a clear message', () => {
    assert.throws(() => build('conflict', { points: 2.5 }), /Capture points: use a whole number from 1 to 15/);
    assert.throws(() => build('hold', { radius: '' }), /Hold area radius/);
    assert.throws(() => build('shrink', { last: 5000, span: 3000 }), /smaller than the first/);
});
