/**
 * Runs the exported Enforce containment code as JavaScript, so the maths the
 * mod uses is tested, not a copy of it. The same code was also run in
 * Workbench play mode.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js/services/zone-runtime-template.js'), 'utf8');
const Template = vm.runInNewContext(`const window = {};${source};ZoneRuntimeTemplate`);

/** Body of an Enforce method, turned into JavaScript that reads members from `this`. */
function translate(methodPattern, params) {
    const lines = Template.zoneClass.split('\n');
    const start = lines.findIndex(line => methodPattern.test(line));
    const end = lines.findIndex((line, index) => index > start && line === '    }');
    const body = lines.slice(start + 1, end).join('\n')
        .replace(/foreach \(vector (\w+) : (\w+)\)/g, 'for (const $1 of $2)')
        .replace(/\b(?:float|int|bool|vector) (\w+) =/g, 'let $1 =')
        .replace(/= m_aPoints\[0\]/g, '= [...m_aPoints[0]]') // vectors are values in Enforce
        .replace(/\b(m_\w+|HasArea|UpdateBounds)\b/g, 'this.$1')
        .replace(/this\.m_aPoints\.Count\(\)/g, 'this.m_aPoints.length')
        .replace(/Math\.Min/g, 'Math.min').replace(/Math\.Max/g, 'Math.max');
    return new Function(...params, body);
}

const methods = {
    HasArea: translate(/bool HasArea\(\)/, []),
    IsInside: translate(/bool IsInside\(/, ['position']),
    UpdateBounds: translate(/void UpdateBounds\(\)/, [])
};
const shape = (m_sShape, points = [], extra = {}) => Object.assign(Object.create(methods), {
    m_sShape, m_aPoints: points.map(([x, z]) => [x, 0, z]), m_bHasBounds: false, ...extra
});
const inside = (zone, x, z, height = 0) => zone.IsInside([x, height, z]);

test('an L shape excludes its notch, although the enclosing circle covers it', () => {
    const zone = shape('polygon', [[0, 100], [60, 100], [60, 120], [20, 120], [20, 160], [0, 160]]);
    assert.equal(inside(zone, 10, 150), true);
    assert.equal(inside(zone, 50, 110), true);
    assert.equal(inside(zone, 50, 150), false);
    assert.equal(inside(zone, -1, 110), false);
});

test('drawing direction and height do not matter', () => {
    const corners = [[100, 20], [140, 20], [140, 50], [100, 50]];
    for (const points of [corners, [...corners].reverse()]) {
        const zone = shape('rectangle', points);
        assert.equal(inside(zone, 120, 35, 900), true);
        assert.equal(inside(zone, 120, 55), false);
        assert.equal(inside(zone, 99, 35), false);
    }
});

test('a circle uses its own radius', () => {
    const zone = shape('circle', [], { m_vCenter: [120, 0, 140], m_fRadius: 25 });
    assert.equal(inside(zone, 144, 140), true);
    assert.equal(inside(zone, 138, 158), false);
});

test('a self-crossing freehand shape counts every filled part as inside', () => {
    // Pentagram: the editor fills the centre too.
    const star = [0, 2, 4, 1, 3].map(i => [Math.sin(i * 2 * Math.PI / 5) * 10, Math.cos(i * 2 * Math.PI / 5) * 10]);
    assert.equal(inside(shape('polygon', star), 0, 0), true);
    assert.equal(inside(shape('polygon', star), 0, -9), false);
});

test('lines and degenerate shapes have no inside', () => {
    assert.equal(inside(shape('line', [[0, 0], [80, 60]]), 40, 30), false);
    assert.equal(inside(shape('polygon', [[0, 0], [80, 60]]), 40, 30), false);
    assert.equal(inside(shape('polygon'), 0, 0), false);
});
