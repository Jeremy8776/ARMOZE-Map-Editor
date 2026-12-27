/**
 * Mounts the modal and inspector markup before the UI modules look it up.
 * Lives in a file because the page's Content-Security-Policy blocks inline
 * scripts.
 */
document.getElementById('ui-modals').innerHTML = [
    UITemplates.FLOATING_CONTROLS,
    UITemplates.EXPORT_MODAL,
    UITemplates.CALIBRATION_MODAL,
    UITemplates.GRID_SETTINGS_MODAL,
    UITemplates.TERRAIN_MODAL,
    UITemplates.BRIEFING_MODAL,
    UITemplates.TEMPLATES_MODAL
].join('');

document.addEventListener('DOMContentLoaded', () => {
    window.LucideIconUtils?.hydrate(document);
});
