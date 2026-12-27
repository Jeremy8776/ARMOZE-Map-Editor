/**
 * Mod Export UI
 *
 * The "Send to mod" part of the export window. The main process remembers the
 * addon folder, validates it and writes the files. This class only builds the
 * scripts, asks before a file is replaced, and shows the result.
 */
class ModExportUI {
    constructor(app, api = window.electronAPI) {
        this.app = app;
        this.api = api;
        this.busy = false;
    }

    init() {
        this.section = document.getElementById('modExportSection');
        this.folder = document.getElementById('modFolderPath');
        this.compile = document.getElementById('modCompileCheck');
        this.sendButton = document.getElementById('btnSendToMod');
        if (!this.section || !this.api?.sendToMod) return; // plain browser: no disk access
        this.section.hidden = false;
        this.sendButton.hidden = false;
        document.getElementById('btnChooseModFolder').addEventListener('click', () => this.chooseFolder());
        this.sendButton.addEventListener('click', () => this.send());
        this.api.getModFolder().then(dir => this.showFolder(dir)).catch(() => this.showFolder(null));
    }

    showFolder(dir) {
        this.dir = dir || null;
        this.folder.textContent = dir || 'No mod folder chosen';
        this.folder.title = dir || '';
    }

    get notifications() { return this.app.notificationService; }

    /** @returns {Promise<boolean>} true when a folder is set */
    async chooseFolder() {
        const result = await this.api.chooseModFolder();
        if (!result.ok) {
            await this.notifications.showAlert(result.error, { title: 'Mod Folder', tone: 'danger' });
            return false;
        }
        this.showFolder(result.dir);
        return !!result.dir;
    }

    /** Both buttons need a folder, and only one send may run at a time. */
    async withFolder(task) {
        if (this.busy) return;
        this.busy = true;
        this.sendButton.disabled = true;
        try {
            if (!this.dir && !await this.chooseFolder()) return;
            await task();
        } catch (error) {
            await this.notifications.showAlert(error?.message || 'Could not send to the mod.', { title: 'Send Failed', tone: 'danger' });
        } finally {
            this.busy = false;
            this.sendButton.disabled = false;
        }
    }

    /** Only the plugin that reads zones back. It needs no zones on the map. */
    sendReader() {
        return this.withFolder(async () => {
            const files = await this.writeScripts({ reader: WorkbenchReaderTemplate.source });
            if (files) await this.notifications.showAlert(ModExportUI.sentMessage(files), { title: 'Sent to Mod' });
        });
    }

    send() {
        return this.withFolder(async () => {
            if (!this.app.exportDialogUI.applyCoordinateInputs()) return;
            if (this.app.exportHandler.isEmpty('all') || !await this.app.exportDialogUI.confirmCoordinates()) return;
            const scripts = this.app.exportHandler.buildModScripts(ExportHandler.readSettings(this.app));
            if (!scripts) return;
            const files = await this.writeScripts(scripts);
            if (!files) return;
            if (this.compile.checked) await this.checkCompile(files);
            else await this.notifications.showAlert(ModExportUI.sentMessage(files), { title: 'Sent to Mod' });
        });
    }

    /** @returns {Promise<string[]|null>} written files, or null when stopped */
    async writeScripts(scripts) {
        const result = await this.sendWithApproval(approved => this.api.sendToMod({ scripts, approved }));
        return result && result.files;
    }

    /**
     * Send, and ask first when a file is not ours to replace.
     * @param {(approved: Object) => Promise<Object>} send
     * @returns {Promise<Object|null>} the result, or null when stopped
     */
    async sendWithApproval(send) {
        let approved = {};
        for (;;) {
            const result = await send(approved);
            if (!result.ok) throw new Error(result.error);
            if (result.sent) return result;
            // Ask again if a file changed while the question was open.
            const replace = await this.notifications.showConfirm(ModExportUI.conflictMessage(result.conflicts), {
                title: 'Replace Files?', confirmLabel: 'Replace', cancelLabel: 'Keep My Files', tone: 'danger'
            });
            if (!replace) return null;
            approved = Object.fromEntries(result.conflicts.map(({ file, checksum }) => [file, checksum]));
        }
    }

    async checkCompile(files) {
        this.notifications.showToast('Files sent. Checking them in Workbench…', 'info', 6000);
        const result = await this.api.checkMod();
        const { title, message, tone } = ModExportUI.describeCheck(result);
        await this.notifications.showAlert(`${ModExportUI.sentMessage(files)} ${message}`, { title, tone });
    }

    static sentMessage(files) {
        return `Written: ${files.join(', ')}.`;
    }

    static conflictMessage(conflicts) {
        const list = conflicts.map(({ file, edited }) =>
            `${file} ${edited ? 'was changed after ARMOZE wrote it' : 'was not written by this version of ARMOZE'}.`);
        return `${list.join(' ')} Replacing loses what is in there now. Nothing has been written yet.`;
    }

    static describeCheck(result) {
        if (!result.ok || result.status === 'unknown') {
            return { title: 'Not Checked', tone: 'danger', message: `The compile check could not run. ${result.error || result.reason}` };
        }
        if (result.status === 'pass') {
            return { title: 'Compile Check Passed', tone: 'info', message: 'Your mod compiles in Workbench.' };
        }
        const shown = result.errors.slice(0, 5).join(' | ');
        const more = result.errors.length > 5 ? ` (and ${result.errors.length - 5} more)` : '';
        return {
            title: 'Compile Check Failed',
            tone: 'danger',
            message: shown ? `${shown}${more}` : 'The errors are outside your mod folder, for example in a mod it depends on. Open Workbench for details.'
        };
    }
}

window.ModExportUI = ModExportUI;
