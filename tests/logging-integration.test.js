const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function readProjectFile(relativePath) {
    return fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
}

test('main process persists lifecycle and renderer diagnostics', () => {
    const source = readProjectFile('main.js');

    assert.match(source, /createAppLogger/);
    assert.match(source, /app\.getPath\('userData'\).*['"]logs['"]/s);
    assert.match(source, /process\.on\('uncaughtException'/);
    assert.match(source, /process\.on\('unhandledRejection'/);
    assert.match(source, /ipcMain\.on\('renderer-log'/);
    assert.match(source, /ipcMain\.handle\('open-logs-folder'/);
});

test('preload forwards renderer failures and exposes the logs folder', () => {
    const source = readProjectFile('preload.js');

    assert.match(source, /window\.addEventListener\('error'/);
    assert.match(source, /window\.addEventListener\('unhandledrejection'/);
    assert.match(source, /ipcRenderer\.send\('renderer-log'/);
    assert.match(source, /openLogsFolder:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('open-logs-folder'\)/);
});
