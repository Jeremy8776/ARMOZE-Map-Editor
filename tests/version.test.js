// Every place that shows or publishes the version must agree with package.json.
// A mismatch means the app shows an old version, or the release has no notes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const { version } = JSON.parse(read('package.json'));

test('the version is the same everywhere', () => {
    const lock = JSON.parse(read('package-lock.json'));
    assert.equal(lock.version, version);
    assert.equal(lock.packages[''].version, version);
    assert.equal(read('js/constants.js').match(/APP_VERSION: 'v([^']+)'/)[1], version);
    assert.equal(read('index.html').match(/id="appVersionLink"[^>]*>v([^<]+)</)[1], version);
    assert.equal(read('docs.html').match(/class="version">v([^<]+)</)[1], version);
});

test('the changelog has a dated entry for this version', () => {
    const headings = read('CHANGELOG.md').split(/\r?\n/);
    assert.ok(headings.some((line) => line.startsWith(`## [${version}] - 20`)));
});
