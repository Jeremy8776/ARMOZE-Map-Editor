const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MODULE = path.join(__dirname, '..', 'tools', 'LibExtract.psm1');
const windowsOnly = { skip: process.platform !== 'win32' };

/** Run a script against the real module, with .cmd stubs for the two tools. */
function runModule(script, files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'armoze-extract-'));
    try {
        for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
        const result = spawnSync('powershell.exe', [
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
            `Import-Module '${MODULE}' -Force; Set-Location '${dir}'; ${script}`
        ], { encoding: 'utf8', timeout: 60000 });
        assert.equal(result.status, 0, result.stderr);
        return result.stdout.trim();
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('search matches a whole path of any length, either slash and any case', windowsOnly, () => {
    const long = `Assets\\${'VeryLongFolderName\\'.repeat(6)}Map_01.edds`;
    const report = JSON.stringify({ files: [{ path: `${long}.bak` }, { path: long }] });
    const output = runModule(`
        $pak = Get-Item .\\data.pak
        $hit = Find-PakEntry -PakFiles @($pak) -ResourcePath '${long.replace(/\\/g, '/').toUpperCase()}' -PakInspectorPath "$PWD\\inspect.cmd"
        $hit.Path
        [string]($null -eq (Find-PakEntry -PakFiles @($pak) -ResourcePath 'Map_01.edds' -PakInspectorPath "$PWD\\inspect.cmd"))
    `, { 'data.pak': '', 'report.json': report, 'inspect.cmd': '@copy "%~dp0report.json" data.json >nul\r\n' });
    assert.deepEqual(output.split(/\r?\n/), [long.replace(/\\/g, '/'), 'True']);
});

test('each texture converts to its own image', windowsOnly, () => {
    const output = runModule(`
        foreach ($n in 'A','B') { Get-Content -LiteralPath (Convert-EddsToImage -EddsFilePath "$PWD\\$n.edds" -Edds2ImagePath "$PWD\\convert.cmd" -PreferredFormat png) }
    `, { 'A.edds': 'image-a', 'B.edds': 'image-b', 'convert.cmd': '@copy "%~1" "%~n1.png" >nul\r\n' });
    assert.deepEqual(output.split(/\r?\n/), ['image-a', 'image-b']);
});
