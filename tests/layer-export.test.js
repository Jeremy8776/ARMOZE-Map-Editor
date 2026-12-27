const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('image export draws layers bottom first, each zone with its label', () => {
    const calls = [];
    const state = [];
    const ctx = new Proxy({ lineCap: 'butt' }, {
        get(target, key) {
            if (key === 'save') return () => state.push(target.lineCap);
            if (key === 'restore') return () => { target.lineCap = state.pop(); };
            if (key in target) return target[key];
            return () => {};
        }
    });
    const context = {
        module: {},
        Utils: { hexToRgba: color => color },
        document: { createElement: () => ({ getContext: () => ctx }) }
    };
    context.window = context;
    for (const file of ['js/services/export-image-options.js', 'js/zones/zone-geometry.js', 'js/zones/zone-shape-painter.js']) {
        vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    }
    vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '../js/zones/zone-export-renderer.js'), 'utf8')}\nmodule.exports = ZoneExportRenderer;`, context);

    const line = { id: 'line', visible: true, shape: 'line', color: '#ffffff', x1: 0, y1: 0, x2: 1, y2: 1 };
    const box = { id: 'box', visible: true, shape: 'rectangle', color: '#ffffff', x: 0, y: 0, width: 1, height: 1 };
    const hidden = { ...box, id: 'hidden', visible: false };
    const logo = { id: 'logo' };
    const renderer = new context.module.exports({ mapImage: {}, mapWidth: 1, mapHeight: 1 }, { getZones: () => [line, box, hidden] }, {
        drawZoneLabel: zone => calls.push(zone.id),
        drawImageOverlays: (target, options) => calls.push(options.overlays[0].id),
        getLayers: () => [
            { kind: 'zone', item: line }, { kind: 'overlay', item: logo },
            { kind: 'zone', item: hidden }, { kind: 'zone', item: box }
        ]
    });
    renderer.exportAsImage();
    assert.deepEqual(calls, ['line', 'logo', 'box']);
    assert.equal(ctx.lineCap, 'butt');
});
