const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Regression: the 1.7.0 Export window grew past a 1080p view, which put its
// export and close buttons off screen. The body must scroll, not the window grow.
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of the first rule with exactly this selector. */
function rule(css, selector) {
    const match = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, name]) => name.trim() === selector);
    assert.ok(match, `no rule for ${selector}`);
    return Object.fromEntries(match[2].split(';').filter(line => line.includes(':')).map(line => {
        const colon = line.indexOf(':');
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    }));
}

test('a window is limited to the view height and its body scrolls', () => {
    const css = read('css/modal.css');
    const modal = rule(css, '.modal');
    assert.equal(modal.display, 'flex');
    assert.equal(modal['flex-direction'], 'column');
    assert.match(modal['max-height'], /^(\d+)vh$/);
    assert.ok(parseInt(modal['max-height'], 10) <= 100);

    const body = rule(css, '.modal-body');
    assert.equal(body['overflow-y'], 'auto');
    assert.equal(body['min-height'], '0');
    for (const part of ['.modal-header', '.modal-footer']) assert.equal(rule(css, part).flex, '0 0 auto');

    // The feedback form sits between the window and its body, so it must pass the limit on.
    const form = rule(css, '.modal > form');
    assert.equal(form.display, 'flex');
    assert.equal(form['min-height'], '0');
});

test('no later stylesheet lifts the window height limit', () => {
    for (const name of fs.readdirSync(path.join(root, 'css')).filter(file => file.endsWith('.css'))) {
        for (const [, selector, body] of read(`css/${name}`).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
            if (!/(\.modal|-modal)$/.test(selector.trim())) continue;
            assert.doesNotMatch(body, /max-height\s*:\s*none|(^|[;\s])height\s*:\s*\d+px/, `${name}: ${selector.trim()}`);
        }
    }
});

test('export buttons sit in the fixed footer, outside the scrolling body', () => {
    const source = read('js/ui/ui-templates.js');
    const modal = source.slice(source.indexOf('id="exportModal"'), source.indexOf('CALIBRATION_MODAL'));
    const body = modal.indexOf('class="modal-body"');
    const footer = modal.indexOf('class="modal-footer"');
    assert.ok(body !== -1 && footer !== -1, 'the export window needs a body and a footer');
    assert.ok(body < footer);
    for (const id of ['btnCancelExport', 'btnSendToMod', 'btnConfirmExport']) assert.ok(modal.indexOf(id) > footer, id);
});

test('the feedback form is a direct child of its window', () => {
    // `.modal > form` passes the height limit on only while this holds.
    const source = read('js/ui/feedback-ui.js');
    // Count open containers rather than match the markup, so header changes are free.
    const start = source.search(/<div\b[^>]*\bfeedback-modal\b/);
    const end = source.indexOf('<form', start);
    assert.ok(start !== -1 && end !== -1, 'the feedback window needs a form');
    const between = source.slice(start, end);
    const count = (pattern) => (between.match(pattern) || []).length;
    const depth = count(/<(div|section|article)\b/g) - count(/<\/(div|section|article)>/g);
    assert.equal(depth, 1, 'only the window itself may be open around the form');
});
