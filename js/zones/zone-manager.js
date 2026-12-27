/**
 * Zone Manager Module
 * Handles zone data, CRUD operations, and selection
 *
 * Selection: `selectedZoneIds` holds every selected zone. The last one is
 * `selectedZoneId`, the zone the inspector shows. Setting selectedZoneId
 * always leaves at most that one zone selected.
 *
 * Locks: updateZone, updateZones and deleteZone leave a locked zone alone,
 * apart from the fields in UNLOCKED_FIELDS. Code that changes a zone object
 * directly must check `locked` itself.
 */
class ZoneManager {
    constructor(renderCallback) {
        this.zones = this.loadFromStorage();
        this.selectedZoneIds = [];
        this.hoveredZoneId = null;
        this.requestRender = renderCallback;

        // Callbacks
        this.onZoneCreated = null;
        this.onZoneSelected = null;
        this.onZoneUpdated = null;
        this.onZoneDeleted = null;
    }

    /** What can still change on a locked zone. */
    static get UNLOCKED_FIELDS() { return ['locked', 'visible', 'group', 'layerOrder']; }

    get selectedZoneId() {
        return this.selectedZoneIds[this.selectedZoneIds.length - 1] ?? null;
    }

    set selectedZoneId(id) {
        this.selectedZoneIds = id ? [id] : [];
    }

    saveToStorage() {
        try {
            localStorage.setItem('mapOverlay_zones', JSON.stringify(this.zones));
        } catch (e) {
            console.warn('Failed to save zones to local storage');
        }
    }

    loadFromStorage() {
        try {
            const data = localStorage.getItem('mapOverlay_zones');
            return data ? ProjectSanitizer.zones(JSON.parse(data)) : [];
        } catch (e) {
            console.warn('Failed to load zones from local storage');
            return [];
        }
    }

    getZones() {
        return this.zones;
    }

    getZone(id) {
        return this.zones.find(z => z.id === id);
    }

    getSelectedZone() {
        return this.getZone(this.selectedZoneId);
    }

    getSelectedZones() {
        return this.selectedZoneIds.map(id => this.getZone(id)).filter(Boolean);
    }

    isSelected(id) {
        return this.selectedZoneIds.includes(id);
    }

    /** A complete zone from its shape and any fields that differ from the defaults. Not added yet. */
    buildZone(type, shape) {
        return {
            id: Utils.generateId(),
            name: `Zone ${this.zones.length + 1}`,
            profileId: 'safe',
            color: '#00ff88',
            visible: true,
            showLabel: true,
            labelText: `Zone ${this.zones.length + 1}`,
            labelColor: '#ffffff',
            labelOpacity: 1.0,
            labelBgColor: '#000000',
            labelBgOpacity: 0.7,
            labelFontSize: Constants?.LABEL_SIZE_MEDIUM || 14,
            labelSize: 'medium',
            labelFontFamily: 'rajdhani',
            labelBold: false,
            labelItalic: false,
            labelShadow: false,
            labelOffsetX: 0,
            labelOffsetY: 0,
            borderLabelMode: 'none',
            patternLabelMode: 'none',
            shape: type,
            ...shape
        };
    }

    /** For zones and images. A copy must not claim the Workbench entity of the original. It starts unlocked and outside groups. */
    static unlinkCopy(zone) {
        delete zone.workbenchKey;
        delete zone.workbenchLink;
        delete zone.locked;
        delete zone.group;
        return zone;
    }

    createZone(type, shape) {
        const zone = this.buildZone(type, shape);

        this.zones.push(zone);
        this.selectZone(zone.id);

        if (this.onZoneCreated) {
            this.onZoneCreated(zone);
        }

        this.saveToStorage();
        this.requestRender();
        return zone;
    }

    canUpdate(zone, updates) {
        return !!zone && (!zone.locked || Object.keys(updates).every(key => ZoneManager.UNLOCKED_FIELDS.includes(key)));
    }

    /**
     * Change several zones as one edit. `change` is given each zone and returns
     * the fields to change, or null to leave it alone.
     * @returns {number} how many zones changed
     */
    updateZones(ids, change, options = {}) {
        let count = 0;
        let last = null;
        this.zones = this.zones.map(zone => {
            const updates = ids.includes(zone.id) ? change(zone) : null;
            if (!updates || !this.canUpdate(zone, updates)) return zone;
            count++;
            last = { ...zone, ...updates };
            return last;
        });
        if (!count) return 0;
        this.onZoneUpdated?.(this.getSelectedZone() || last, options);
        if (options.persist !== false) this.saveToStorage();
        this.requestRender();
        return count;
    }

    /** Move zones by a Map of id to {dx, dy}, as one edit. */
    moveZones(moves) {
        return this.updateZones([...moves.keys()], zone => {
            const { dx, dy } = moves.get(zone.id);
            return Utils.offsetZone({ ...zone }, dx, dy);
        });
    }

    /** Update the zone in the inspector, and copy changes in its look to the rest of the selection. */
    updateSelection(updates, options = {}) {
        const primary = this.getSelectedZone();
        if (!this.canUpdate(primary, updates)) return null;
        const look = ZoneStyle.changes(primary, updates);
        if (this.selectedZoneIds.length > 1 && Object.keys(look).length) {
            this.zones = this.zones.map(zone => (
                zone.id !== primary.id && this.isSelected(zone.id) && !zone.locked ? { ...zone, ...look } : zone
            ));
        }
        return this.updateZone(primary.id, updates, options);
    }

    updateZone(id, updates, options = {}) {
        const zoneIndex = this.zones.findIndex(z => z.id === id);
        if (zoneIndex !== -1 && this.canUpdate(this.zones[zoneIndex], updates)) {
            this.zones[zoneIndex] = { ...this.zones[zoneIndex], ...updates };
            const updatedZone = this.zones[zoneIndex];

            if (this.onZoneUpdated) {
                this.onZoneUpdated(updatedZone, options);
            }

            if (options.persist !== false) {
                this.saveToStorage();
            }

            if (options.render !== false) {
                this.requestRender();
            }

            return updatedZone;
        }

        return null;
    }

    deleteZone(id) {
        return this.deleteZones([id]) > 0;
    }

    /** @returns {number} how many were deleted. Locked zones stay. */
    deleteZones(ids) {
        const deleted = this.zones.filter(zone => ids.includes(zone.id) && !zone.locked).map(zone => zone.id);
        if (!deleted.length) return 0;
        this.zones = this.zones.filter(zone => !deleted.includes(zone.id));
        if (deleted.some(id => this.isSelected(id))) {
            this.selectZones(this.selectedZoneIds.filter(id => !deleted.includes(id)));
        }
        this.onZoneDeleted?.(deleted);
        this.saveToStorage();
        this.requestRender();
        return deleted.length;
    }

    selectZone(zoneId) {
        this.selectZones(zoneId ? [zoneId] : []);
    }

    /** Select these zones. The inspector shows the last one. */
    selectZones(ids) {
        this.selectedZoneIds = [...new Set(ids)].filter(id => this.getZone(id));
        this.onZoneSelected?.(this.getSelectedZone());
        this.requestRender();
    }

    toggleSelected(id) {
        this.selectZones(this.isSelected(id)
            ? this.selectedZoneIds.filter(other => other !== id)
            : [...this.selectedZoneIds, id]);
    }

    setHoveredZone(zoneId) {
        if (this.hoveredZoneId !== zoneId) {
            this.hoveredZoneId = zoneId;
            this.requestRender();
            return true;
        }
        return false;
    }

    findZoneAtPoint(point, zoom = 1) {
        // Search in reverse order (top-most first)
        for (let i = this.zones.length - 1; i >= 0; i--) {
            const zone = this.zones[i];
            if (!zone.visible || zone.locked) continue;

            if (ZoneGeometry.contains(zone, point, 1 / zoom)) return zone;
        }
        return null;
    }

}

// Export for use in other modules
window.ZoneManager = ZoneManager;
