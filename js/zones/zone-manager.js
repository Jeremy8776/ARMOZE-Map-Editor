/**
 * Zone Manager Module
 * Handles zone data, CRUD operations, and selection
 */
class ZoneManager {
    constructor(renderCallback) {
        this.zones = this.loadFromStorage();
        this.selectedZoneId = null;
        this.hoveredZoneId = null;
        this.requestRender = renderCallback;

        // Callbacks
        this.onZoneCreated = null;
        this.onZoneSelected = null;
        this.onZoneUpdated = null;
        this.onZoneDeleted = null;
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

    /** A copy must not claim the Workbench entity of the original. */
    static unlinkCopy(zone) {
        delete zone.workbenchKey;
        delete zone.workbenchLink;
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

    updateZone(id, updates, options = {}) {
        const zoneIndex = this.zones.findIndex(z => z.id === id);
        if (zoneIndex !== -1) {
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
        const index = this.zones.findIndex(z => z.id === id);
        if (index !== -1) {
            this.zones.splice(index, 1);
            if (this.selectedZoneId === id) {
                this.selectZone(null);
            }

            if (this.onZoneDeleted) {
                this.onZoneDeleted(id);
            }
            this.saveToStorage();
            this.requestRender();
        }
    }

    selectZone(zoneId) {
        this.selectedZoneId = zoneId;
        const zone = this.getZone(zoneId);

        if (this.onZoneSelected) {
            this.onZoneSelected(zone);
        }
        this.requestRender();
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
            if (!zone.visible) continue;

            if (ZoneGeometry.contains(zone, point, 10 / zoom)) return zone;
        }
        return null;
    }

}

// Export for use in other modules
window.ZoneManager = ZoneManager;
