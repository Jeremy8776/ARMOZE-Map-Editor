/**
 * Arrange Panel
 *
 * Top section of the inspector. For several selected zones it aligns, spaces
 * and groups them, and hides the settings that belong to one zone only. For a
 * locked layer it turns the settings off and offers to unlock it.
 */
class ArrangePanel {
    static get BUTTONS() {
        return [
            ['align', 'left', 'align-start-vertical', 'Align Left'],
            ['align', 'centerX', 'align-center-vertical', 'Align Centres Across'],
            ['align', 'right', 'align-end-vertical', 'Align Right'],
            ['align', 'top', 'align-start-horizontal', 'Align Top'],
            ['align', 'centerY', 'align-center-horizontal', 'Align Centres Down'],
            ['align', 'bottom', 'align-end-horizontal', 'Align Bottom'],
            ['distribute', 'x', 'align-horizontal-space-around', 'Equal Gaps Across (3 or more zones)'],
            ['distribute', 'y', 'align-vertical-space-around', 'Equal Gaps Down (3 or more zones)']
        ];
    }

    constructor(propertiesUI) {
        this.ui = propertiesUI;
        this.element = null;
    }

    init() {
        this.panel = this.ui.elements.floatingControls;
        const grid = this.panel?.querySelector('.property-grid');
        if (!grid) return;
        this.grid = grid;
        this.element = document.createElement('div');
        this.element.className = 'arrange-panel';
        this.element.innerHTML = `
            <div class="arrange-lock-note" role="status"><i data-lucide="lock"></i><span></span></div>
            <div class="arrange-buttons">${ArrangePanel.BUTTONS.map(([action, value, icon, title]) => `
                <button type="button" class="btn-icon-small" data-arrange="${action}" data-value="${value}" title="${title}"><i data-lucide="${icon}"></i></button>`).join('')}
            </div>
            <div class="arrange-actions">
                <button type="button" class="btn btn-secondary" data-arrange="group">Group</button>
                <button type="button" class="btn btn-secondary" data-arrange="ungroup">Ungroup</button>
                <button type="button" class="btn btn-secondary" data-arrange="lock">Lock</button>
            </div>`;
        grid.before(this.element);
        this.element.addEventListener('click', (event) => {
            const button = event.target.closest('[data-arrange]');
            if (button) this.run(button.dataset.arrange, button.dataset.value);
        });
        window.LucideIconUtils?.hydrate(this.element);
    }

    run(action, value) {
        const actions = this.ui.app.layerActions;
        if (action === 'align') actions.align(value);
        else if (action === 'distribute') actions.distribute(value);
        else if (action === 'group') actions.groupSelected();
        else if (action === 'ungroup') actions.ungroupSelected();
        else actions.toggleLockSelected();
    }

    button(action) { return this.element.querySelector(`[data-arrange="${action}"]`); }

    /** `zone` is null when an image is selected. */
    render(zone) {
        if (!this.element) return;
        const zones = zone ? this.ui.app.zoneManager.getSelectedZones() : [];
        const items = zone ? zones : [this.ui.getSelectedOverlay()].filter(Boolean);
        const isMulti = zones.length > 1;
        const lockedCount = items.filter(item => item.locked).length;
        const active = zone || items[0];

        this.panel.classList.toggle('is-multi-mode', isMulti);
        this.panel.classList.toggle('is-locked-mode', lockedCount > 0);
        // The form shows the active layer, so it cannot be used while that one is locked.
        this.grid.inert = !!active?.locked;
        const color = this.ui.elements.quickZoneColor;
        if (color) color.disabled = !!active?.locked;
        if (isMulti) {
            const kicker = this.panel.querySelector('.zone-inspector-kicker');
            if (kicker) kicker.textContent = `${zones.length} Zones Selected`;
        }

        this.element.querySelector('.arrange-lock-note span').textContent = items.length === 1
            ? 'Locked. Unlock it to move, change or delete it.'
            : `${lockedCount} of ${items.length} are locked and stay as they are. Other zones align to them.`;
        this.element.querySelectorAll('[data-arrange="distribute"]').forEach(button => {
            button.disabled = zones.filter(item => !item.locked).length < 3;
        });
        this.button('ungroup').hidden = !zones.some(item => item.group);
        this.button('lock').textContent = lockedCount && lockedCount === items.length ? 'Unlock' : 'Lock';
    }
}

window.ArrangePanel = ArrangePanel;
