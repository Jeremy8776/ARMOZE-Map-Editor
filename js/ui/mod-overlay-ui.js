/**
 * Mod Overlay UI
 *
 * One action that puts the overlay on the in-game map of the chosen mod: it
 * draws the visible zones and images, builds the texture and the script that
 * places it, and hands them to the main process. Doing it again replaces them.
 * The folder and the question before a file is replaced belong to ModExportUI.
 */
class ModOverlayUI {
    constructor(app, api = window.electronAPI) {
        this.app = app;
        this.api = api;
    }

    init() {
        if (!this.api?.sendOverlayToMod) return; // plain browser: no disk access
        for (const id of ['btnPushOverlay', 'btnPushOverlayToolbar']) {
            const button = document.getElementById(id);
            button.hidden = false;
            button.addEventListener('click', () => this.push());
        }
    }

    /** Large enough for thin lines on a small map, small enough for the game to load. */
    static textureSize(mapWidth, mapHeight) {
        const side = (length) => Math.min(ModOverlayUI.MAX_SIDE, Math.max(ModOverlayUI.MIN_SIDE, ExportImageOptions.nextPowerOf2(length)));
        return { width: side(mapWidth), height: side(mapHeight) };
    }

    push() {
        if (!this.api?.sendOverlayToMod) return undefined;
        const { app } = this;
        return app.modExportUI.withFolder(async () => {
            const isExportOpen = app.elements.exportModal.classList.contains('visible');
            if (isExportOpen && !app.exportDialogUI.applyCoordinateInputs()) return;
            if (app.exportHandler.isEmpty('image') || !await app.exportDialogUI.confirmCoordinates()) return;
            app.notificationService.showToast('Making the overlay…', 'info', 2000);
            const overlay = await this.build();
            const result = await app.modExportUI.sendWithApproval(approved => this.api.sendOverlayToMod({ ...overlay, approved }));
            if (!result) return;
            if (isExportOpen) app.exportDialogUI.hide();
            await this.report(result);
        });
    }

    async build() {
        const { core, coordinateSystem, renderer } = this.app;
        const { width, height } = ModOverlayUI.textureSize(core.mapWidth, core.mapHeight);
        const canvas = renderer.exportAsImage({
            annotationMode: ExportHandler.readSettings(this.app).annotationMode,
            size: { width, height }
        });
        const script = OverlayScriptTemplate.build(OverlayScriptTemplate.boundsOf(coordinateSystem, core.mapWidth, core.mapHeight));
        const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
        const [texture, blob] = await Promise.all([
            TextureEncoder.encode(data, width, height),
            new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
        ]);
        if (!blob) throw new Error('The overlay image could not be made.');
        return { png: new Uint8Array(await blob.arrayBuffer()), texture, script };
    }

    /** A window the first time or when the script changed, only a short note after that. */
    async report({ reload }) {
        const { notificationService } = this.app;
        if (!reload) {
            notificationService.showToast('Overlay replaced. Open the map again in Workbench to see it.', 'success');
            return;
        }
        await notificationService.showAlert(
            'The overlay is in your mod. In Workbench, start the game mode and open the map to see it. If Workbench is open now, stop the game mode and choose Reload Scripts in the Script Editor first. You only need to do that again when the calibration changes.',
            { title: 'Overlay Sent' }
        );
    }
}

ModOverlayUI.MIN_SIDE = 2048;
ModOverlayUI.MAX_SIDE = 4096;

window.ModOverlayUI = ModOverlayUI;
