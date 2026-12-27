/**
 * Layer Group UI
 *
 * The group rows of the layer list. Which groups are folded is only a matter
 * of display, so it is kept here and not in the project.
 */
class LayerGroupUI {
    constructor(app) {
        this.app = app;
        this.folded = new Set();
    }

    /**
     * Rows for the list, top first: a header before the members of each group.
     * @returns {Array} {group, layers, index} for a header, {layer, index} for a layer
     */
    static rows(layers, folded = new Set()) {
        const rows = [];
        let current = null;
        layers.forEach((layer, index) => {
            const group = layer.item.group || null;
            if (group && group !== current) {
                rows.push({ group, index, layers: layers.filter(({ item }) => item.group === group) });
            }
            current = group;
            if (!group || !folded.has(group)) rows.push({ layer, index });
        });
        return rows;
    }

    renderHeader({ group, layers, index }) {
        const name = Utils.escapeHtml(group);
        const isFolded = this.folded.has(group);
        const isHidden = layers.every(({ item }) => item.visible === false);
        const isLocked = layers.every(({ item }) => item.locked);
        const button = (action, icon, title, isOn = false) => `
            <button type="button" class="zone-action-btn ${isOn ? 'is-on' : ''}" data-group-action="${action}" title="${title}"><i data-lucide="${icon}"></i></button>`;
        return `
            <div class="layer-group" data-group="${name}" data-layer-index="${index}" draggable="true">
                <button type="button" class="layer-group-fold" data-group-action="fold" title="${isFolded ? 'Open Group' : 'Fold Group'}" aria-expanded="${!isFolded}"><i data-lucide="${isFolded ? 'chevron-right' : 'chevron-down'}"></i></button>
                <button type="button" class="layer-group-name" data-group-action="select" title="Select the Group">${name}</button>
                <span class="layer-group-count">${layers.length}</span>
                <div class="zone-item-actions">
                    ${button('rename', 'pencil', 'Rename Group')}
                    ${button('ungroup', 'ungroup', 'Ungroup')}
                    ${button('lock', isLocked ? 'lock' : 'lock-open', isLocked ? 'Unlock Group' : 'Lock Group', isLocked)}
                    ${button('visible', isHidden ? 'eye-off' : 'eye', isHidden ? 'Show Group' : 'Hide Group', true)}
                </div>
            </div>`;
    }

    attach(list) {
        list.querySelectorAll('.layer-group').forEach(row => {
            row.addEventListener('click', (event) => {
                const button = event.target.closest('[data-group-action]');
                this.run(button?.dataset.groupAction || 'select', row.dataset.group);
            });
        });
    }

    async run(action, group) {
        const actions = this.app.layerActions;
        if (action === 'select') actions.selectGroup(group);
        else if (action === 'lock') actions.toggleLocked(actions.groupLayers(group));
        else if (action === 'visible') actions.toggleVisible(actions.groupLayers(group));
        else if (action === 'ungroup') actions.ungroup(group);
        else if (action === 'rename') {
            const name = await this.app.notificationService.showPrompt('', {
                title: 'Rename Group', defaultValue: group, confirmLabel: 'Save'
            });
            if (name) actions.renameGroup(group, name);
        } else {
            if (!this.folded.delete(group)) this.folded.add(group);
            this.app.zoneListUI.updateZoneList();
        }
    }
}

window.LayerGroupUI = LayerGroupUI;
