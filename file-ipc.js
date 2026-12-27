/**
 * File IPC for project saves and opening folders.
 *
 * Invariants: a save reports success only after the file is on disk, and
 * open-path only ever opens a local folder, never a file or a network share.
 */
const path = require('path');
const fs = require('fs/promises');
const { BrowserWindow } = require('electron');

async function assertLocalDirectory(candidate) {
    if (typeof candidate !== 'string' || !/^[A-Za-z]:[\\/]/.test(candidate)) {
        throw new Error('Only local folders can be opened.');
    }
    const resolved = path.normalize(candidate);
    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat?.isDirectory()) throw new Error('That folder does not exist.');
    return resolved;
}

/** Write through a sibling temp file so a failed save keeps the old project. */
async function writeFileSafely(filePath, content) {
    const tempPath = `${filePath}.tmp`;
    try {
        await fs.writeFile(tempPath, content, 'utf8');
        await fs.rename(tempPath, filePath);
    } catch (error) {
        await fs.unlink(tempPath).catch(() => {});
        throw error;
    }
}

function registerFileIpc({ ipcMain, dialog, shell }) {
    ipcMain.handle('open-path', async (event, candidate) => {
        await shell.openPath(await assertLocalDirectory(candidate));
    });

    ipcMain.handle('save-project-file', async (event, content) => {
        if (typeof content !== 'string') throw new Error('Project data must be text.');
        const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
            title: 'Save Project',
            defaultPath: 'map_project.json',
            filters: [{ name: 'ARMOZE project', extensions: ['json'] }]
        });
        if (result.canceled || !result.filePath) return { saved: false };
        await writeFileSafely(result.filePath, content);
        return { saved: true };
    });
}

module.exports = { assertLocalDirectory, registerFileIpc, writeFileSafely };
