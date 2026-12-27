/**
 * Context Menu Manager
 * Handles right-click context menus for zones and layer items
 */
class ContextMenu {
    constructor(app) {
        this.app = app;
        this.menu = null;

        this.init();
    }

    init() {
        // Close menu on click outside
        document.addEventListener('click', () => this.hide());
        document.addEventListener('contextmenu', (e) => {
            // Prevent default and close existing menu if clicking elsewhere
            if (!e.target.closest('.context-menu')) {
                this.hide();
            }
        });

        // Close on escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.hide();
        });
    }

    /**
     * Show context menu for a zone item in the layer list
     */
    showForZoneItem(e, zoneId) {
        e.preventDefault();
        e.stopPropagation();

        const zone = this.app.zoneManager.getZone(zoneId);
        if (!zone) return;

        if (!this.app.zoneManager.isSelected(zoneId)) {
            this.app.zoneManager.selectZone(zoneId);
        }
        this.show(e.clientX, e.clientY, this.zoneItems(zone));
    }

    /**
     * Show context menu on the canvas
     * @param {Array} extra - items for the exact place that was clicked
     */
    showForCanvas(e, zone = null, extra = []) {
        e.preventDefault();
        e.stopPropagation(); // or the document listener closes the menu at once
        this.show(e.clientX, e.clientY, zone ? this.zoneItems(zone, extra) : [this.pasteItem()]);
    }

    pasteItem() {
        const { layerActions } = this.app;
        return {
            icon: 'clipboard-paste', label: 'Paste', shortcut: 'Ctrl+V',
            disabled: !layerActions.clipboard.length, action: () => layerActions.paste()
        };
    }

    /** Actions for this zone, or for the whole selection when it is part of one. */
    zoneItems(zone, extra = []) {
        const { layerActions } = this.app;
        const ids = layerActions.targets(zone.id);
        const layers = layerActions.zoneLayers(ids);
        const allLocked = layers.every(({ item }) => item.locked);
        const anyVisible = layers.some(({ item }) => item.visible);
        const isGrouped = layers.some(({ item }) => item.group);
        return [
            ...(ids.length === 1 ? [{ icon: 'edit-3', label: 'Rename', disabled: zone.locked, action: () => this.renameZone(zone.id) }] : []),
            { icon: 'copy', label: 'Duplicate', shortcut: 'Ctrl+D', action: () => layerActions.duplicate(ids) },
            { separator: true },
            { icon: 'clipboard-copy', label: 'Copy', shortcut: 'Ctrl+C', action: () => layerActions.copy(ids) },
            this.pasteItem(),
            { separator: true },
            ...(ids.length > 1 ? [{ icon: 'group', label: 'Group', shortcut: 'Ctrl+G', action: () => layerActions.groupSelected() }] : []),
            ...(isGrouped ? [{ icon: 'ungroup', label: 'Ungroup', shortcut: 'Ctrl+Shift+G', action: () => layerActions.ungroupSelected() }] : []),
            { icon: allLocked ? 'lock-open' : 'lock', label: allLocked ? 'Unlock' : 'Lock', shortcut: 'Ctrl+L', action: () => layerActions.toggleLocked(layers) },
            { icon: anyVisible ? 'eye-off' : 'eye', label: anyVisible ? 'Hide' : 'Show', action: () => layerActions.toggleVisible(layers) },
            { separator: true },
            ...extra,
            { icon: 'trash-2', label: 'Delete', shortcut: 'Del', danger: true, disabled: allLocked, action: () => layerActions.deleteZones(ids) }
        ];
    }

    /**
     * Display the context menu at position
     */
    show(x, y, items) {
        this.hide();

        this.menu = document.createElement('div');
        this.menu.className = 'context-menu';

        items.forEach(item => {
            if (item.separator) {
                const sep = document.createElement('div');
                sep.className = 'context-menu-separator';
                this.menu.appendChild(sep);
            } else {
                const menuItem = document.createElement('div');
                menuItem.className = 'context-menu-item';
                if (item.danger) menuItem.classList.add('danger');
                if (item.disabled) {
                    menuItem.classList.add('disabled');
                    menuItem.style.opacity = '0.5';
                    menuItem.style.pointerEvents = 'none';
                }

                menuItem.innerHTML = `
                    <i data-lucide="${item.icon}"></i>
                    <span>${item.label}</span>
                    ${item.shortcut ? `<span class="shortcut">${item.shortcut}</span>` : ''}
                `;

                menuItem.addEventListener('click', () => {
                    item.action();
                    this.hide();
                });

                this.menu.appendChild(menuItem);
            }
        });

        document.body.appendChild(this.menu);

        // Position menu (ensure it doesn't go off screen)
        const rect = this.menu.getBoundingClientRect();
        if (x + rect.width > window.innerWidth) {
            x = window.innerWidth - rect.width - 10;
        }
        if (y + rect.height > window.innerHeight) {
            y = window.innerHeight - rect.height - 10;
        }

        this.menu.style.left = x + 'px';
        this.menu.style.top = y + 'px';

        window.LucideIconUtils?.hydrate(this.menu);
    }

    hide() {
        if (this.menu) {
            this.menu.remove();
            this.menu = null;
        }
    }

    // ==================== ACTIONS ====================

    async renameZone(zoneId) {
        const zone = this.app.zoneManager.getZone(zoneId);
        if (!zone) return;
        const name = (await this.app.notificationService.showPrompt('', {
            title: 'Rename Zone', defaultValue: zone.name, confirmLabel: 'Save'
        }))?.trim();
        if (!name) return;
        // A label the user did not change follows the name.
        const updates = zone.labelText === zone.name ? { name, labelText: name } : { name };
        this.app.zoneManager.updateZone(zoneId, updates);
        this.app.layerActions.refreshInspector();
    }

    /**
     * Handle keyboard shortcuts for the selected zones
     */
    handleKeyboard(e) {
        const { layerActions, zoneManager } = this.app;
        const ids = [...zoneManager.selectedZoneIds];
        const hasLayer = ids.length > 0 || !!this.app.imageOverlayManager.getSelectedOverlay();
        const key = e.key.toLowerCase();
        const run = {
            a: !e.shiftKey && (() => layerActions.selectAll()),
            d: ids.length && (() => layerActions.duplicate(ids)),
            c: ids.length && (() => layerActions.copy(ids)),
            v: layerActions.clipboard.length && (() => layerActions.paste()),
            g: ids.length && (() => (e.shiftKey ? layerActions.ungroupSelected() : layerActions.groupSelected())),
            l: hasLayer && (() => layerActions.toggleLockSelected())
        }[key];
        if (!run) return false;
        e.preventDefault();
        run();
        return true;
    }
}

// Export for use
window.ContextMenu = ContextMenu;
