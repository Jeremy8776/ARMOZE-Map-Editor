const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { createEditor } = require('./helpers/editor-harness');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

/** Load a main-process module with a stub for electron. */
function loadMain(file) {
    const original = Module._load;
    Module._load = (request, ...rest) => (request === 'electron' ? { BrowserWindow: class {} } : original(request, ...rest));
    try { return require(path.join(root, file)); } finally { Module._load = original; }
}

const PAYLOAD = '"><img src=x onerror=alert(1)>';

test('project data cannot carry markup, bad geometry or remote images', () => {
    const { context } = createEditor();
    const project = context.ProjectManager.prototype.normalizeProjectData({
        zones: [
            { id: PAYLOAD, name: 'A\nEvil();', shape: 'circle', cx: 1, cy: 1, radius: 1, color: PAYLOAD, labelColor: '#abc', fillOpacity: PAYLOAD },
            { id: 'same', shape: PAYLOAD, points: [{ x: 1, y: 1 }] },
            { id: 'same', shape: 'line', x1: 0, y1: 0, x2: 1, y2: 1 },
            { shape: 'circle', cx: '1', cy: 1, radius: 1 },
            { shape: 'constructor' },
            null
        ],
        overlays: [{ id: PAYLOAD, src: '//evil/share/a.png', tintColor: PAYLOAD }, { id: 'ok', src: 'data:image/png;base64,AA' }],
        coordinateSystem: { scale: -1 }
    });
    const [first, second, third] = project.zones;
    assert.equal(project.zones.length, 3);
    assert.doesNotMatch(JSON.stringify(project), /onerror|evil/);
    assert.equal(first.name, 'A Evil();');
    assert.equal(first.color, '#00ff88');
    assert.equal(first.labelColor, '#aabbcc');
    assert.equal('fillOpacity' in first, false);
    assert.equal(second.shape, 'polygon');
    assert.notEqual(second.id, third.id);
    assert.equal(project.overlays[1].src, 'data:image/png;base64,AA');
    assert.equal(project.coordinateSystem, null);
});

test('autosaved data goes through the same gate at startup', () => {
    const zone = { id: PAYLOAD, name: 'A', shape: 'circle', cx: 1, cy: 1, radius: 1, color: PAYLOAD };
    const editor = createEditor({ storage: { mapOverlay_zones: JSON.stringify([zone]) } });
    assert.equal(editor.app.zoneManager.getZones().length, 1);
    assert.doesNotMatch(JSON.stringify(editor.app.zoneManager.getZones()), /onerror/);
});

test('escaped text is safe inside attributes', () => {
    const { context } = createEditor();
    assert.equal(context.Utils.escapeHtml(PAYLOAD).includes('"'), false);
    assert.equal(context.Utils.escapeHtml("a'<b>&"), 'a&#39;&lt;b&gt;&amp;');
});

test('pages load only bundled files under a content security policy', () => {
    for (const page of ['index.html', 'docs.html']) {
        const html = read(page);
        assert.match(html, /Content-Security-Policy[^>]*script-src 'self';/, page);
        const loaded = html.replace(/<link rel="canonical"[^>]*>/, ''); // metadata, never fetched
        assert.doesNotMatch(loaded, /<(script|link)[^>]+(src|href)="https?:/, page);
        assert.doesNotMatch(html, /<script>/, page);
        for (const [, file] of loaded.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) {
            assert.equal(fs.existsSync(path.join(root, file)), true, `${page}: ${file}`);
        }
    }
    for (const [, file] of read('css/fonts.css').matchAll(/url\('([^']+)'\)/g)) {
        assert.equal(fs.existsSync(path.join(root, 'css', file)), true, file);
    }
});

test('open-path accepts only existing local folders', async () => {
    const { assertLocalDirectory } = loadMain('file-ipc.js');
    await assert.rejects(assertLocalDirectory(__filename));
    await assert.rejects(assertLocalDirectory('\\\\server\\share'));
    await assert.rejects(assertLocalDirectory('https://example.com'));
    await assert.rejects(assertLocalDirectory(null));
    if (process.platform === 'win32') {
        assert.equal(await assertLocalDirectory(__dirname), path.normalize(__dirname));
    }
});

test('a failed save leaves the previous project file alone', async () => {
    const { writeFileSafely } = loadMain('file-ipc.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'armoze-save-'));
    const file = path.join(dir, 'project.json');
    await writeFileSafely(file, 'old');
    await assert.rejects(writeFileSafely(file, { not: 'text' }));
    assert.equal(fs.readFileSync(file, 'utf8'), 'old');
    await writeFileSafely(file, 'new');
    assert.equal(fs.readFileSync(file, 'utf8'), 'new');
    assert.deepEqual(fs.readdirSync(dir), ['project.json']);
    fs.rmSync(dir, { recursive: true });
});

test('only the project GitHub pages may open from a link', () => {
    const { isProjectGitHubUrl } = loadMain('editor-window.js');
    const repo = 'Owner/Repo';
    assert.equal(isProjectGitHubUrl('https://github.com/Owner/Repo', repo), true);
    assert.equal(isProjectGitHubUrl('https://github.com/Owner/Repo/releases', repo), true);
    assert.equal(isProjectGitHubUrl('https://github.com/Owner/RepoEvil', repo), false);
    assert.equal(isProjectGitHubUrl('https://github.com.evil.test/Owner/Repo', repo), false);
    assert.equal(isProjectGitHubUrl('file:///C:/x.exe', repo), false);
});

test('the extractor ignores a supplied tools folder and never prompts', () => {
    const { buildExtractorSpawnOptions } = require('../extractor-ipc');
    const { args } = buildExtractorSpawnOptions({ action: 'BulkAll', toolsDir: 'C:\\evil' }, 'C:\\app\\tools');
    assert.equal(args.join(' ').includes('evil'), false);
    assert.equal(args[args.indexOf('-File') + 1], path.join('C:\\app\\tools', 'ExtractTexture.ps1'));
    assert.equal(args.includes('-NonInteractive'), true);
    assert.equal(args[args.indexOf('-Action') + 1], 'BulkAll');
});
