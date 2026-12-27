/**
 * Zone List UI Module
 * Handles the shared layer panel rendering and interactions.
 */
class ZoneListUI {
    constructor(app) {
        this.app = app;
        this.elements = null;
        this.groups = new LayerGroupUI(app);
    }

    /**
     * Initialize the zone list UI
     * @param {Object} elements - DOM elements for zone list
     */
    init(elements) {
        this.elements = {
            zoneCount: elements.zoneCount,
            zoneList: elements.zoneList,
            zoneCoords: elements.zoneCoords || document.getElementById('zoneCoords'),
            layersSection: elements.layersSection || document.getElementById('layersSection'),
            zoneDataSection: elements.zoneDataSection || document.getElementById('zoneDataSection'),
            zonePanelResizer: elements.zonePanelResizer || document.getElementById('zonePanelResizer')
        };
        this.setupCompactDataSection();
    }

    setupCompactDataSection() {
        const dataSection = this.elements.zoneDataSection;
        const resizer = this.elements.zonePanelResizer;
        if (!dataSection) return;

        localStorage.removeItem('mapOverlay_zone_data_height');
        dataSection.style.flexBasis = '56px';
        if (resizer) resizer.style.display = 'none';
    }

    getLayers() {
        if (this.app.layerOrderService) {
            return this.app.layerOrderService.getLayers({ order: 'top-first' });
        }

        const zones = this.app.zoneManager.getZones().map(zone => ({
            kind: 'zone',
            id: zone.id,
            item: zone
        }));
        const overlays = (this.app.imageOverlayManager?.getOverlays?.() || []).map(overlay => ({
            kind: 'overlay',
            id: overlay.id,
            item: overlay
        }));
        return [...zones, ...overlays];
    }

    /**
     * Update the shared layer list display.
     */
    updateZoneList() {
        const layers = this.getLayers();
        this.elements.zoneCount.textContent = layers.length;

        if (layers.length === 0) {
            this.elements.zoneList.innerHTML = `
                <div class="empty-state">
                    <p>No layers created yet</p>
                    <p class="hint">Use the drawing tools or add a branding image</p>
                </div>
            `;
            if (this.elements.zoneCoords) {
                this.elements.zoneCoords.innerHTML = 'Select a layer to view its data.';
            }
            return;
        }

        this.elements.zoneList.innerHTML = LayerGroupUI.rows(layers, this.groups.folded)
            .map(row => (row.group ? this.groups.renderHeader(row) : this.renderLayerItem(row.layer, row.index))).join('');

        this.attachEventListeners();
        this.groups.attach(this.elements.zoneList);
        this.updateZoneListSelection();

        window.LucideIconUtils?.hydrate(this.elements.zoneList);
    }

    renderLayerItem(layer, index = 0) {
        const { kind, id, item } = layer;
        const iconMarkup = this.getLayerTypeIconMarkup(layer);
        const safeId = this.escapeHtml(id);
        const accentColor = kind === 'zone' ? this.escapeHtml(item.color) : '#7ad7ff';
        const metaLabel = kind === 'zone' ? this.getZoneMetaLabel(item) : this.getOverlayMetaLabel(item);
        const expandTitle = kind === 'zone' ? 'Show Properties' : 'Select Overlay';
        const name = kind === 'zone'
            ? (item.name || 'Zone')
            : (this.app.imageOverlayManager?.getOverlayDisplayName(item) || 'overlay');

        return `
            <div class="zone-item ${item.group ? 'in-group' : ''} ${item.locked ? 'is-locked' : ''}" data-layer-id="${safeId}" data-layer-kind="${kind}" data-layer-index="${index}" draggable="true">
                <div class="zone-shape-icon" style="color: ${accentColor}">
                    ${iconMarkup}
                </div>
                <div class="zone-item-info">
                    <div class="zone-item-name">${this.escapeHtml(name)}</div>
                    <div class="zone-item-meta">
                        <span class="profile-tag">${metaLabel}</span>
                    </div>
                </div>
                <div class="zone-item-actions">
                    <button class="zone-action-btn zone-action-expand" data-layer-id="${safeId}" data-layer-kind="${kind}" title="${expandTitle}">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                    </button>
                    <button class="zone-action-btn zone-action-delete" data-layer-id="${safeId}" data-layer-kind="${kind}" title="${item.locked ? 'Unlock to Delete' : 'Delete'}" ${item.locked ? 'disabled' : ''}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                    </button>
                    <button class="zone-action-btn zone-lock ${item.locked ? 'is-on' : ''}" data-layer-id="${safeId}" data-layer-kind="${kind}" title="${item.locked ? 'Unlock' : 'Lock'}"><i data-lucide="${item.locked ? 'lock' : 'lock-open'}"></i></button>
                    <button class="zone-visibility" data-layer-id="${safeId}" data-layer-kind="${kind}" title="${item.visible ? 'Hide' : 'Show'}">
                        ${item.visible ? this.getEyeIcon() : this.getEyeOffIcon()}
                    </button>
                </div>
            </div>
        `;
    }

    attachEventListeners() {
        this.setupLayerDragAndDrop();

        this.elements.zoneList.querySelectorAll('.zone-item').forEach(item => {
            item.addEventListener('click', (e) => {
                const layerId = item.dataset.layerId;
                const layerKind = item.dataset.layerKind;

                if (
                    e.target.closest('.zone-visibility') ||
                    e.target.closest('.zone-action-btn')
                ) {
                    return;
                }

                if (layerKind === 'zone' && (e.ctrlKey || e.metaKey)) {
                    this.app.zoneManager.toggleSelected(layerId);
                    return;
                }
                if (layerKind === 'zone' && e.shiftKey && this.app.zoneManager.selectedZoneId) {
                    this.selectRange(layerId);
                    return;
                }

                if (layerKind === 'zone') {
                    this.app.zoneManager.selectZone(layerId);
                    const zone = this.app.zoneManager.getZone(layerId);
                    if (zone && this.app.zonePropertiesUI) {
                        this.app.zonePropertiesUI.showZoneProperties(zone);
                    }
                } else {
                    this.app.imageOverlayManager?.selectOverlay(layerId);
                }
            });

            item.addEventListener('contextmenu', (e) => {
                if (item.dataset.layerKind === 'zone') {
                    this.app.contextMenu.showForZoneItem(e, item.dataset.layerId);
                }
            });
        });

        this.elements.zoneList.querySelectorAll('.zone-action-expand').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const layerId = btn.dataset.layerId;
                const layerKind = btn.dataset.layerKind;

                if (layerKind === 'zone') {
                    const zone = this.app.zoneManager.getZone(layerId);
                    if (zone) {
                        this.app.zoneManager.selectZone(layerId);
                        if (this.app.zonePropertiesUI) {
                            this.app.zonePropertiesUI.showZoneProperties(zone);
                        }
                    }
                } else {
                    this.app.imageOverlayManager?.selectOverlay(layerId);
                }
            });
        });

        this.elements.zoneList.querySelectorAll('.zone-action-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const layerId = btn.dataset.layerId;
                this.app.layerActions.deleteLayer(btn.dataset.layerKind, layerId);
            });
        });

        this.elements.zoneList.querySelectorAll('.zone-lock').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const layer = this.app.layerOrderService.getLayer(btn.dataset.layerKind, btn.dataset.layerId);
                if (layer) this.app.layerActions.toggleLocked([layer]);
            });
        });

        this.elements.zoneList.querySelectorAll('.zone-visibility').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const layerId = btn.dataset.layerId;
                const layerKind = btn.dataset.layerKind;

                if (layerKind === 'zone') {
                    const zone = this.app.zoneManager.getZone(layerId);
                    if (zone) {
                        this.app.zoneManager.updateZone(zone.id, { visible: !zone.visible });
                    }
                } else {
                    const overlay = this.app.imageOverlayManager?.getOverlay(layerId);
                    if (overlay) {
                        this.app.imageOverlayManager.updateOverlay(overlay.id, { visible: !overlay.visible });
                    }
                }

                this.updateZoneList();
            });
        });
    }

    /** Select every zone from the active one to this one, in list order. */
    selectRange(id) {
        const { zoneManager } = this.app;
        const zones = this.getLayers().filter(({ kind }) => kind === 'zone').map(layer => layer.id);
        const from = zones.indexOf(zoneManager.selectedZoneId);
        const to = zones.indexOf(id);
        const range = zones.slice(Math.min(from, to), Math.max(from, to) + 1);
        zoneManager.selectZones(from > to ? range.reverse() : range);
    }

    setupLayerDragAndDrop() {
        const items = Array.from(this.elements.zoneList.querySelectorAll('.zone-item[draggable], .layer-group'));
        let draggedLayer = null;

        const clearDragClasses = () => {
            items.forEach(item => {
                item.classList.remove('is-dragging', 'is-drag-over');
            });
        };

        items.forEach(item => {
            item.addEventListener('dragstart', (e) => {
                if (e.target.closest('.zone-item-actions')) {
                    e.preventDefault();
                    return;
                }

                draggedLayer = {
                    id: item.dataset.layerId,
                    kind: item.dataset.layerKind,
                    group: item.dataset.group
                };
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', draggedLayer.group || `${draggedLayer.kind}:${draggedLayer.id}`);
                item.classList.add('is-dragging');
            });

            item.addEventListener('dragend', () => {
                draggedLayer = null;
                clearDragClasses();
            });

            item.addEventListener('dragover', (e) => {
                if (!draggedLayer) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                items.forEach(candidate => candidate.classList.remove('is-drag-over'));
                item.classList.add('is-drag-over');
            });

            item.addEventListener('drop', (e) => {
                e.preventDefault();
                if (!draggedLayer) return;

                const targetIndex = parseInt(item.dataset.layerIndex, 10);
                if (!Number.isFinite(targetIndex)) return;

                const dragged = draggedLayer;
                draggedLayer = null;
                clearDragClasses();
                this.app.layerActions.drop(dragged, targetIndex);
            });
        });
    }

    isLayerSelected(kind, id) {
        if (kind === 'zone') {
            return id === this.app.zoneManager.selectedZoneId;
        }
        return id === this.app.imageOverlayManager?.selectedOverlayId;
    }

    getLayerTypeIconMarkup(layer) {
        if (layer.kind === 'overlay') {
            return this.getOverlayTypeIconMarkup(layer.item);
        }

        return this.getZoneTypeIconMarkup(layer.item);
    }

    getZoneTypeIconMarkup(zone) {
        if (MarkerCatalog.isMarker(zone)) {
            return this.buildTypeIcon(['<path d="M6 20V4.5"/>', '<path d="M6 5h12l-3 4 3 4H6"/>']);
        }
        if (MarkerCatalog.isRoute(zone)) return this.getZoneShapeIconMarkup(zone);
        const typeKey = (zone?.profileId || '').toLowerCase();

        switch (typeKey) {
            case 'safe':
                return this.buildTypeIcon([
                    '<path d="M12 3.5 18.5 6v5.2c0 3.9-2.3 6.9-6.5 9.3-4.2-2.4-6.5-5.4-6.5-9.3V6z"/>',
                    '<path d="m9.2 11.8 1.9 1.9 3.7-4.1"/>'
                ]);
            case 'restricted':
                return this.buildTypeIcon([
                    '<path d="M12 3.5 18.5 6v5.2c0 3.9-2.3 6.9-6.5 9.3-4.2-2.4-6.5-5.4-6.5-9.3V6z"/>',
                    '<path d="M9 9.2h6"/>',
                    '<path d="M8.6 15.4 15.4 8.6"/>'
                ]);
            case 'blufor':
                return this.buildTypeIcon([
                    '<path d="m12 4 6.8 4-6.8 4-6.8-4z"/>',
                    '<path d="m12 12 6 3.6-6 3.4-6-3.4z"/>'
                ]);
            case 'opfor':
                return this.buildTypeIcon([
                    '<path d="m12 4.5 5.5 5.5-5.5 5.5-5.5-5.5z"/>',
                    '<path d="M12 7.3v5.4"/>',
                    '<path d="M9.3 10h5.4"/>'
                ]);
            default:
                return this.getZoneShapeIconMarkup(zone);
        }
    }

    getZoneShapeIconMarkup(zone) {
        if (zone?.shape === 'circle') {
            return this.buildTypeIcon(['<circle cx="12" cy="12" r="6.2"/>']);
        }

        if (zone?.shape === 'rectangle') {
            return this.buildTypeIcon(['<rect x="5.5" y="6.2" width="13" height="11.6" rx="1.8"/>']);
        }

        if (zone?.shape === 'line') {
            return this.buildTypeIcon([
                '<path d="M6.5 16.5 17.5 7.5"/>',
                '<circle cx="6.5" cy="16.5" r="1.4" fill="currentColor" stroke="none"/>',
                '<circle cx="17.5" cy="7.5" r="1.4" fill="currentColor" stroke="none"/>'
            ]);
        }

        if (zone?.shape === 'polyline') {
            return this.buildTypeIcon(['<path d="M5.5 16.5 10 9l4 5 4.5-7.5"/>']);
        }

        return this.buildTypeIcon(['<path d="m12 5 6 4.4v5.2L12 19l-6-4.4V9.4z"/>']);
    }

    getOverlayTypeIconMarkup(overlay) {
        if (overlay?.sourceType === 'svg') {
            return this.buildTypeTextBadge('SVG');
        }

        return this.buildTypeIcon([
            '<rect x="5.2" y="6" width="13.6" height="12" rx="2"/>',
            '<circle cx="9.1" cy="10" r="1.4"/>',
            '<path d="m7.2 16 3.2-3.2 2.4 2.2 3.9-4"/>'
        ]);
    }

    buildTypeIcon(paths) {
        return `
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                ${paths.join('')}
            </svg>
        `;
    }

    buildTypeTextBadge(text) {
        return `
            <span aria-hidden="true" style="font-size:9px; font-weight:800; letter-spacing:0.08em; line-height:1; color:currentColor;">
                ${this.escapeHtml(text)}
            </span>
        `;
    }

    getZoneMetaLabel(zone) {
        if (MarkerCatalog.isMarker(zone)) {
            return `${MarkerCatalog.AFFILIATIONS[zone.affiliation].label} ${MarkerCatalog.TYPES[zone.markerType].label}`;
        }
        if (MarkerCatalog.isRoute(zone)) return MarkerCatalog.ROUTES[zone.routeType].label;
        if (this.app.zonePropertiesUI?.profiles?.[zone.profileId]) {
            return this.escapeHtml(this.app.zonePropertiesUI.profiles[zone.profileId].name);
        }
        return zone.profileId === 'custom' ? 'Custom' : 'Direct';
    }

    getOverlayMetaLabel(overlay) {
        const baseLabel = overlay.sourceType === 'svg' ? 'SVG Logo' : 'Branding';
        return overlay.tintEnabled ? `${baseLabel} Tinted` : baseLabel;
    }

    syncOverlayTintControls(overlay) {
        if (!overlay || !this.elements?.zoneList) return;

        const row = this.elements.zoneList.querySelector(`.zone-item[data-layer-kind="overlay"][data-layer-id="${CSS.escape(overlay.id)}"]`);
        if (!row) return;

        const meta = row.querySelector('.profile-tag');
        if (meta) {
            meta.textContent = this.getOverlayMetaLabel(overlay);
        }
    }

    /**
     * Update shared layer selection highlighting.
     */
    updateZoneListSelection() {
        this.elements.zoneList.querySelectorAll('.zone-item').forEach(item => {
            const layerId = item.dataset.layerId;
            const layerKind = item.dataset.layerKind;
            const isSelected = this.isLayerSelected(layerKind, layerId);
            const isMultiSelected = layerKind === 'zone' && this.app.zoneManager.isSelected(layerId);

            item.classList.toggle('selected', isSelected);
            item.classList.toggle('multi-selected', isMultiSelected && !isSelected);
        });
    }

    /**
     * Escape HTML entities
     * @param {string} text - Text to escape
     * @returns {string} Escaped text
     */
    escapeHtml(text) {
        return Utils.escapeHtml(text);
    }

    /**
     * Get SVG icon for visible eye
     * @returns {string} Eye icon HTML
     */
    getEyeIcon() {
        return `<i data-lucide="eye"></i>`;
    }

    /**
     * Get SVG icon for hidden eye
     * @returns {string} Eye-off icon HTML
     */
    getEyeOffIcon() {
        return `<i data-lucide="eye-off"></i>`;
    }
}

// Export for use in other modules
window.ZoneListUI = ZoneListUI;
