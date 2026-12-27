/**
 * Layer Actions
 *
 * Everything the user can do to the selected layers, in one place, so the
 * right-click menu, the shortcuts, the layer list and the inspector behave the
 * same. Each action is one undo step.
 *
 * Groups have no list of their own. A group is every layer whose `group` field
 * holds the same name, so undo, saving and loading need nothing extra. The
 * actions keep the members next to each other in the layer order.
 */
class LayerActions {
    constructor(app) {
        this.app = app;
        this.clipboard = [];
    }

    get zones() { return this.app.zoneManager; }
    get order() { return this.app.layerOrderService; }

    toast(message, tone = 'info') {
        this.app.notificationService?.showToast(message, tone);
    }

    /** The zones an action on this zone means: the whole selection if it is part of it. */
    targets(zoneId) {
        return this.zones.isSelected(zoneId) ? [...this.zones.selectedZoneIds] : [zoneId];
    }

    /** Layers changed directly: store them, record one undo step and redraw. */
    finish() {
        const { app } = this;
        this.order.persist();
        app.commitEdit();
        app.zoneListUI.updateZoneList();
        app.updateUI();
        this.refreshInspector();
        app.requestRender();
    }

    refreshInspector() {
        const overlay = this.app.imageOverlayManager.getSelectedOverlay();
        if (overlay) this.app.zonePropertiesUI.showOverlayProperties(overlay, true);
        else this.app.zonePropertiesUI.showZoneProperties(this.zones.getSelectedZone(), true);
    }

    updateLayers(layers, updates) {
        if (!layers.length) return;
        layers.forEach(({ item }) => Object.assign(item, updates));
        this.finish();
    }

    zoneLayers(ids) {
        return this.order.getLayers().filter(({ kind, id }) => kind === 'zone' && ids.includes(id));
    }

    // ==================== DELETE, COPY, PASTE ====================

    deleteSelected() {
        const overlay = this.app.imageOverlayManager.getSelectedOverlay();
        if (overlay) this.deleteLayer('overlay', overlay.id);
        else this.deleteZones(this.zones.selectedZoneIds);
    }

    deleteLayer(kind, id) {
        if (kind === 'zone') {
            this.deleteZones([id]);
            return;
        }
        if (this.app.imageOverlayManager.getOverlay(id)?.locked) this.toast('That image is locked. Unlock it first.');
        else this.app.imageOverlayManager.deleteOverlay(id);
    }

    deleteZones(ids) {
        const kept = ids.length - this.zones.deleteZones([...ids]);
        if (kept) this.toast(kept === 1 ? 'A locked zone was not deleted. Unlock it first.' : `${kept} locked zones were not deleted. Unlock them first.`);
    }

    copy(ids) {
        // Bottom first, so pasting keeps the order.
        this.clipboard = this.zoneLayers(ids).reverse().map(({ item }) => Utils.deepClone(item));
    }

    duplicate(ids) {
        this.addCopies(this.zoneLayers(ids).reverse().map(({ item }) => item), ' (Copy)', 20);
    }

    paste() {
        this.addCopies(this.clipboard, ' (Pasted)', 30);
    }

    addCopies(zones, suffix, offset) {
        if (!zones.length) return;
        const copies = zones.map(zone => {
            const copy = ZoneManager.unlinkCopy(Utils.deepClone(zone));
            copy.id = Utils.generateId();
            copy.name = zone.name + suffix;
            delete copy.layerOrder; // a shared order would reshuffle the stack
            return Utils.offsetZone(copy, offset);
        });
        copies.forEach(copy => {
            this.zones.zones.push(copy);
            this.order.placeLayerOnTop('zone', copy.id, { render: false });
        });
        this.zones.selectZones(copies.map(copy => copy.id));
        this.finish();
    }

    // ==================== VISIBILITY AND LOCKS ====================

    /** Hide them all, or show them all when every one is hidden. */
    toggleVisible(layers) {
        this.updateLayers(layers, { visible: !layers.some(({ item }) => item.visible !== false) });
    }

    /** Lock them all, or unlock them all when every one is locked. */
    toggleLocked(layers) {
        this.updateLayers(layers, { locked: layers.some(({ item }) => !item.locked) || undefined });
    }

    toggleLockSelected() {
        const overlay = this.app.imageOverlayManager.getSelectedOverlay();
        if (overlay) this.toggleLocked([{ item: overlay }]);
        else this.toggleLocked(this.zoneLayers(this.zones.selectedZoneIds));
    }

    // ==================== SELECT AND ARRANGE ====================

    selectAll() {
        this.app.imageOverlayManager.selectOverlay(null, { render: false });
        this.zones.selectZones(this.zones.getZones().filter(zone => zone.visible && !zone.locked).map(zone => zone.id));
    }

    align(edge) {
        this.zones.moveZones(ZoneArrange.align(this.zones.getSelectedZones(), edge));
    }

    distribute(axis) {
        this.zones.moveZones(ZoneArrange.distribute(this.zones.getSelectedZones(), axis));
    }

    // ==================== GROUPS ====================

    groupLayers(name) {
        return this.order.getLayers().filter(({ item }) => item.group === name);
    }

    nextGroupName() {
        const names = new Set(this.order.getLayers().map(({ item }) => item.group));
        let number = 1;
        while (names.has(`Group ${number}`)) number++;
        return `Group ${number}`;
    }

    /** `name`, or with a number when another group has it. */
    freeGroupName(name) {
        const names = new Set(this.order.getLayers().map(({ item }) => item.group));
        let number = 1;
        while (names.has(number > 1 ? `${name} ${number}` : name)) number++;
        return number > 1 ? `${name} ${number}` : name;
    }

    groupSelected() {
        const ids = this.zones.selectedZoneIds;
        if (ids.length < 2) {
            this.toast('Select two or more zones to group them.');
            return;
        }
        this.setGroup(this.zoneLayers(ids), this.nextGroupName());
    }

    setGroup(layers, name) {
        layers.forEach(({ item }) => { item.group = name; });
        this.gather(name);
        this.finish();
    }

    /** Put the members next to each other, where the top one is. */
    gather(name) {
        const top = this.order.getLayers().findIndex(({ item }) => item.group === name);
        if (top !== -1) this.order.moveLayers(({ item }) => item.group === name, top, { render: false });
    }

    ungroup(name) {
        this.updateLayers(this.groupLayers(name), { group: undefined });
    }

    ungroupSelected() {
        const names = [...new Set(this.zones.getSelectedZones().map(zone => zone.group).filter(Boolean))];
        this.updateLayers(names.flatMap(name => this.groupLayers(name)), { group: undefined });
    }

    renameGroup(name, newName) {
        const clean = ProjectSanitizer.layerFields({ group: newName }).group;
        if (clean && clean !== name) this.setGroup(this.groupLayers(name), clean);
    }

    selectGroup(name) {
        this.app.imageOverlayManager.selectOverlay(null, { render: false });
        this.zones.selectZones(this.groupLayers(name).filter(({ kind }) => kind === 'zone').map(({ id }) => id));
    }

    // ==================== LAYER ORDER ====================

    /**
     * Drop dragged layers on the layer at `targetIndex` of the list. They join
     * its group, or leave theirs when it has none. A dragged group stays whole
     * and is placed beside another group, never inside it.
     */
    drop({ kind, id, group }, targetIndex) {
        const layers = this.order.getLayers();
        const target = layers[targetIndex];
        if (!target) return;
        const dragged = group ? [] : (kind === 'zone' ? this.targets(id) : [id]);
        const isMoved = layer => (group ? layer.item.group === group : layer.kind === kind && dragged.includes(layer.id));
        if (isMoved(target)) return;

        if (group && target.item.group) {
            const indexes = layers.flatMap(({ item }, index) => (item.group === target.item.group ? [index] : []));
            const movesDown = layers.findIndex(isMoved) < targetIndex;
            targetIndex = movesDown ? indexes[indexes.length - 1] : indexes[0];
        }
        this.order.moveLayers(isMoved, targetIndex, { render: false });
        if (!group) layers.filter(isMoved).forEach(({ item }) => { item.group = target.item.group; });
        this.finish();
    }
}

window.LayerActions = LayerActions;
