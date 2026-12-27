/**
 * Inspector section for mission markers and routes: type, side and the prefab
 * that Workbench places. Hides the zone settings that a marker does not use.
 */
class MarkerEditor {
    constructor(propertiesUI) {
        this.ui = propertiesUI;
        this.panel = null;
        this.zone = null;
    }

    init() {
        this.panel = this.ui.elements.floatingControls;
        const grid = this.panel?.querySelector('.property-grid');
        if (!grid) return;

        const options = (items) => Object.entries(items)
            .map(([value, { label }]) => `<option value="${value}">${label}</option>`).join('');
        const group = document.createElement('div');
        group.className = 'marker-property-group';
        group.innerHTML = `
            <div class="property-item marker-only">
                <label for="markerType">Marker Type</label>
                <select id="markerType" class="compact-select">${options(MarkerCatalog.TYPES)}</select>
            </div>
            <div class="property-item marker-only">
                <label for="markerAffiliation">Side</label>
                <select id="markerAffiliation" class="compact-select">${options(MarkerCatalog.AFFILIATIONS)}</select>
            </div>
            <div class="property-item marker-only">
                <label for="markerRingStep">Range Rings</label>
                <div class="ring-fields">
                    <input type="text" inputmode="decimal" id="markerRingStep" class="compact-input" placeholder="Every 500 m" aria-label="Metres between range rings">
                    <select id="markerRingCount" class="compact-select" aria-label="Number of range rings">${[0, ...Array.from({ length: RangeRings.MAX_COUNT }, (_, i) => i + 1)]
                        .map(count => `<option value="${count}">${count ? `${count} ring${count > 1 ? 's' : ''}` : 'None'}</option>`).join('')}</select>
                </div>
            </div>
            <div class="property-item route-only">
                <label for="routeType">Route Type</label>
                <select id="routeType" class="compact-select">${options(MarkerCatalog.ROUTES)}</select>
            </div>
            <div class="property-item" id="markerPrefabItem">
                <label for="markerPrefabPick" id="markerPrefabLabel">Prefab in Workbench</label>
                <select id="markerPrefabPick" class="compact-select"></select>
                <input type="text" id="markerPrefab" class="compact-input" spellcheck="false" placeholder="Prefabs/.../Name.et" aria-label="Prefab path">
                <p class="coordinate-editor-help" id="markerPrefabHelp"></p>
            </div>`;
        grid.prepend(group);

        this.fields = Object.fromEntries(['markerType', 'markerAffiliation', 'routeType', 'markerPrefabPick',
            'markerPrefab', 'markerPrefabHelp', 'markerPrefabItem', 'markerPrefabLabel',
            'markerRingStep', 'markerRingCount'].map(id => [id, document.getElementById(id)]));
        this.fields.markerType.addEventListener('change', (event) => this.changeType('markerType', event.target.value));
        this.fields.routeType.addEventListener('change', (event) => this.changeType('routeType', event.target.value));
        this.fields.markerAffiliation.addEventListener('change', (event) => this.update({
            affiliation: event.target.value,
            color: MarkerCatalog.AFFILIATIONS[event.target.value].color
        }));
        this.fields.markerRingStep.addEventListener('change', () => this.changeRings());
        this.fields.markerRingCount.addEventListener('change', () => this.changeRings());
        this.fields.markerPrefabPick.addEventListener('change', (event) => this.pickPrefab(event.target.value));
        this.fields.markerPrefab.addEventListener('change', (event) => this.typePrefab(event.target.value));
    }

    render(zone) {
        if (!this.fields) return;
        const isMarker = MarkerCatalog.isMarker(zone);
        const isRoute = MarkerCatalog.isRoute(zone);
        this.panel.classList.toggle('is-marker-mode', isMarker);
        this.panel.classList.toggle('is-route-mode', isRoute);
        this.zone = isMarker || isRoute ? zone : null;
        if (!this.zone) return;

        const kind = isMarker ? MarkerCatalog.TYPES[zone.markerType] : MarkerCatalog.ROUTES[zone.routeType];
        this.setSelect('markerType', zone.markerType);
        this.setSelect('markerAffiliation', zone.affiliation);
        this.setSelect('routeType', zone.routeType);
        this.setSelect('markerRingCount', String(zone.ringCount || 0));
        this.fields.markerRingStep.value = zone.ringStep ? `${zone.ringStep} m` : '';
        this.fields.markerPrefabItem.hidden = isRoute && zone.routeType !== 'patrol';
        this.fields.markerPrefabLabel.textContent = isMarker ? 'Prefab in Workbench' : 'Waypoint Prefab in Workbench';

        const prefab = zone.prefab || '';
        const isCustom = !!prefab && !kind.prefabs.includes(prefab);
        this.fields.markerPrefabPick.innerHTML = [
            '<option value="">None, planning only</option>',
            ...kind.prefabs.map(path => `<option value="${Utils.escapeHtml(path)}">${Utils.escapeHtml(MarkerCatalog.prefabName(path))}</option>`),
            '<option value="custom">Other path</option>'
        ].join('');
        this.setSelect('markerPrefabPick', isCustom ? 'custom' : prefab);
        this.showPath(prefab, isCustom);
        this.fields.markerPrefabHelp.textContent = this.helpText(isMarker, prefab);
    }

    helpText(isMarker, prefab) {
        if (!prefab) return isMarker ? 'Drawn on the map only. Workbench skips it.' : 'Workbench gets the line only.';
        return isMarker ? 'ARMOZE: Import Zones places this prefab here.' : 'ARMOZE: Import Zones places one waypoint at each point.';
    }

    setSelect(id, value) {
        if (value === undefined) return;
        this.fields[id].value = value;
        // The themed select shows the text of the real one, and only listens to events.
        this.ui.app.themedSelect?.syncAll?.();
    }

    showPath(prefab, visible) {
        this.fields.markerPrefab.value = prefab;
        this.fields.markerPrefab.hidden = !visible;
    }

    /** A name the user did not change follows the type. So does the prefab, which only fits the old one. */
    changeType(field, value) {
        if (!this.zone) return;
        const catalog = field === 'markerType' ? MarkerCatalog.TYPES : MarkerCatalog.ROUTES;
        const updates = { [field]: value };
        const suggested = catalog[this.zone[field]].prefabs.includes(this.zone.prefab);
        if (suggested && !catalog[value].prefabs.includes(this.zone.prefab)) updates.prefab = '';
        const oldName = this.zone.name;
        if (new RegExp(`^${catalog[this.zone[field]].label} \\d+$`).test(oldName)) {
            updates.name = MarkerCatalog.nextName(this.ui.app.zoneManager.getZones(), catalog[value].label);
            if (this.zone.labelText === oldName) updates.labelText = updates.name;
        }
        this.update(updates);
    }

    /** Either field alone is enough: the other one takes a usual value. */
    changeRings() {
        const text = this.fields.markerRingStep.value.trim().replace(/\s*m$/i, '');
        const hadRings = !!this.zone?.ringCount;
        let count = Number(this.fields.markerRingCount.value);
        if (text && !hadRings && !count) count = 3;
        const rings = RangeRings.fields({ ringStep: text || (hadRings ? 0 : 500), ringCount: count });
        if (text && !(Number(text) > 0 && Number(text) <= RangeRings.MAX_STEP)) {
            this.ui.app.notificationService?.showToast(`Type the metres between rings, from 1 to ${RangeRings.MAX_STEP}.`, 'error');
        }
        this.update(rings);
    }

    pickPrefab(value) {
        if (value !== 'custom') {
            this.update({ prefab: value });
            return;
        }
        this.showPath(this.zone?.prefab || '', true);
        this.fields.markerPrefab.focus();
    }

    typePrefab(value) {
        const prefab = MarkerCatalog.cleanPrefab(value);
        if (value.trim() && !prefab) {
            this.ui.app.notificationService?.showToast('That is not a prefab path. It must end in .et, for example Prefabs/Vehicles/Wheeled/M151A2/M151A2.et', 'error');
            return;
        }
        this.update({ prefab });
    }

    update(updates) {
        if (!this.zone) return;
        const updated = this.ui.app.zoneManager.updateZone(this.zone.id, updates);
        if (updated) this.ui.showZoneProperties(updated, true);
    }
}

window.MarkerEditor = MarkerEditor;
