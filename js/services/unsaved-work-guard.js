/**
 * Unsaved Work Guard
 *
 * Stops the window from closing while a tab has unsaved changes. It hooks
 * beforeunload, so it covers every way out: the close button, Alt+F4, the
 * taskbar, a reload and app quit.
 *
 * beforeunload cannot wait for an answer. The guard cancels the close, asks
 * with the app's own dialog, and closes the window again if the user agrees.
 */
class UnsavedWorkGuard {
    constructor(app) {
        this.app = app;
        this.approved = false;
        this.asking = false;
    }

    init() {
        window.addEventListener('beforeunload', (event) => this.onBeforeUnload(event));
    }

    getUnsavedNames() {
        const names = this.app.tabManager.getTabs().filter(tab => tab.dirty).map(tab => tab.name);
        if (this.app.sessionRecovery.hasHeldWork()) {
            names.push(this.app.sessionRecovery.held.mapName || 'your last session');
        }
        return names;
    }

    onBeforeUnload(event) {
        if (this.approved || !this.getUnsavedNames().length) return;
        event.preventDefault();
        event.returnValue = 'unsaved';
        // In a plain browser the browser shows its own prompt instead.
        if (window.electronAPI?.windowClose) this.askThenClose();
    }

    async askThenClose() {
        if (await this.confirmDiscard('Close ARMOZE')) window.electronAPI.windowClose();
    }

    /** @returns {Promise<boolean>} true when it is safe to close */
    async confirmDiscard(actionLabel) {
        const names = this.getUnsavedNames();
        if (names.length) {
            if (this.asking) return false;
            this.asking = true;
            try {
                const ok = await this.app.notificationService.showConfirm(
                    `These maps have unsaved changes: ${names.join(', ')}. If you continue, the changes will be lost.`,
                    { title: 'Unsaved Changes', confirmLabel: actionLabel, cancelLabel: 'Keep Editing', tone: 'danger' }
                );
                if (!ok) return false;
            } finally {
                this.asking = false;
            }
        }
        this.approved = true;
        return true;
    }

    /** Close did not happen after all, so protect the work again. */
    reset() {
        this.approved = false;
    }
}

window.UnsavedWorkGuard = UnsavedWorkGuard;
