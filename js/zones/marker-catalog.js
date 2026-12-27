/**
 * Marker Catalog
 *
 * What a mission marker or route can be: its types, sides and suggested game
 * prefabs. Pure data and rules, shared by the tools, inspector, project check
 * and exports.
 *
 * A marker is a zone with shape 'marker' (cx, cy), so layers, undo and
 * projects work as for any zone. A route is a 'polyline' with a routeType.
 *
 * Every suggested path was checked against Arma Reforger 1.9.
 */
const MarkerCatalog = {
    TYPES: {
        spawn: { label: 'Spawn', prefabs: [
            'Prefabs/MP/Spawning/SpawnPoint_US.et', 'Prefabs/MP/Spawning/SpawnPoint_USSR.et',
            'Prefabs/MP/Spawning/SpawnPoint_FIA.et', 'Prefabs/MP/Spawning/SpawnPoint_CIV.et'
        ] },
        objective: { label: 'Objective', prefabs: [
            'Prefabs/Systems/Compositions/CapturePoint/CapturePoint_Neutral_metal.et',
            'Prefabs/Systems/Compositions/CapturePoint/CapturePoint_US_metal.et',
            'Prefabs/Systems/Compositions/CapturePoint/CapturePoint_USSR_metal.et',
            'Prefabs/Systems/Compositions/CapturePoint/CapturePoint_FIA_metal.et'
        ] },
        vehicle: { label: 'Vehicle', prefabs: [
            'Prefabs/Vehicles/Wheeled/M151A2/M151A2.et', 'Prefabs/Vehicles/Wheeled/M998/M998_covered.et',
            'Prefabs/Vehicles/Wheeled/M923A1/M923A1_transport.et', 'Prefabs/Vehicles/Wheeled/UAZ469/UAZ469.et',
            'Prefabs/Vehicles/Wheeled/Ural4320/Ural4320_transport.et'
        ] },
        infantry: { label: 'Infantry', prefabs: [
            'Prefabs/Groups/BLUFOR/Group_US_RifleSquad.et', 'Prefabs/Groups/BLUFOR/Group_US_FireTeam.et',
            'Prefabs/Groups/OPFOR/Group_USSR_RifleSquad.et', 'Prefabs/Groups/OPFOR/Group_USSR_FireGroup.et',
            'Prefabs/Groups/INDFOR/Group_FIA_RifleSquad.et', 'Prefabs/Groups/INDFOR/Group_FIA_FireTeam.et'
        ] },
        armour: { label: 'Armour', prefabs: [
            'Prefabs/Vehicles/Wheeled/LAV25/LAV25.et', 'Prefabs/Vehicles/Wheeled/BTR70/BTR70.et',
            'Prefabs/Vehicles/Wheeled/BRDM2/BRDM2.et', 'Prefabs/Vehicles/Wheeled/BTR70/BTR70_FIA.et'
        ] },
        recon: { label: 'Recon', prefabs: [
            'Prefabs/Groups/BLUFOR/Group_US_ReconTeam.et', 'Prefabs/Groups/INDFOR/Group_FIA_ReconTeam.et'
        ] },
        artillery: { label: 'Artillery', prefabs: [
            'Prefabs/Weapons/Mortars/M252/Mortar_M252.et', 'Prefabs/Weapons/Mortars/2B14/Mortar_2B14.et'
        ] },
        hq: { label: 'Headquarters', prefabs: [
            'Prefabs/Compositions/Slotted/SlotFlatSmall/Headquarters_S_US_01.et',
            'Prefabs/Compositions/Slotted/SlotFlatSmall/Headquarters_S_USSR_01.et',
            'Prefabs/Compositions/Slotted/SlotFlatSmall/Headquarters_S_FIA_01.et'
        ] },
        medical: { label: 'Medical', prefabs: [
            'Prefabs/Compositions/Slotted/SlotFlatMedium/FieldHospital_M_US_01.et',
            'Prefabs/Compositions/Slotted/SlotFlatMedium/FieldHospital_M_USSR_01.et',
            'Prefabs/Compositions/Slotted/SlotFlatMedium/FieldHospital_M_FIA_01.et',
            'Prefabs/Vehicles/Wheeled/M998/M997_maxi_ambulance.et', 'Prefabs/Vehicles/Wheeled/UAZ452/UAZ452_ambulance.et'
        ] },
        supply: { label: 'Supply', prefabs: [
            'Prefabs/Compositions/Slotted/SlotFlatSmall/SupplyCache_S_US_01.et',
            'Prefabs/Compositions/Slotted/SlotFlatSmall/SupplyCache_S_USSR_01.et',
            'Prefabs/Compositions/Slotted/SlotFlatSmall/SupplyCache_S_FIA_01.et'
        ] },
        air: { label: 'Aviation', prefabs: [
            'Prefabs/Vehicles/Helicopters/UH1H/UH1H.et', 'Prefabs/Vehicles/Helicopters/UH1H/UH1H_armed.et',
            'Prefabs/Vehicles/Helicopters/Mi8MT/Mi8MT_unarmed_transport.et', 'Prefabs/Vehicles/Helicopters/Mi8MT/Mi8MT_armed.et'
        ] },
        engineer: { label: 'Engineer', prefabs: [
            'Prefabs/Vehicles/Wheeled/M923A1/M923A1_engineer.et', 'Prefabs/Vehicles/Wheeled/Ural4320/Ural4320_engineer.et',
            'Prefabs/Vehicles/Wheeled/Ural4320/Ural4320_engineer_FIA.et'
        ] }
    },

    /** Frame colours follow the light APP-6 set. */
    AFFILIATIONS: {
        friendly: { label: 'Friendly', color: '#80e0ff' },
        hostile: { label: 'Hostile', color: '#ff8080' },
        neutral: { label: 'Neutral', color: '#aaffaa' },
        unknown: { label: 'Unknown', color: '#ffff80' }
    },

    ROUTES: {
        plain: { label: 'Route', prefabs: [] },
        patrol: { label: 'Patrol', prefabs: [
            'Prefabs/AI/Waypoints/AIWaypoint_Patrol.et', 'Prefabs/AI/Waypoints/AIWaypoint_Move.et',
            'Prefabs/AI/Waypoints/AIWaypoint_Defend.et'
        ] },
        phase: { label: 'Phase Line', prefabs: [] }
    },

    isMarker(zone) { return zone?.shape === 'marker'; },
    isRoute(zone) { return zone?.shape === 'polyline' && Object.hasOwn(this.ROUTES, zone.routeType || ''); },

    /** Marker and route fields in a known state. Anything else in them is dropped. */
    fields(zone) {
        if (this.isMarker(zone)) {
            return {
                markerType: Object.hasOwn(this.TYPES, zone.markerType) ? zone.markerType : 'objective',
                affiliation: Object.hasOwn(this.AFFILIATIONS, zone.affiliation) ? zone.affiliation : 'friendly',
                prefab: this.cleanPrefab(zone.prefab),
                ...RangeRings.fields(zone),
                routeType: undefined
            };
        }
        const isRoute = this.isRoute(zone);
        return {
            markerType: undefined,
            affiliation: undefined,
            ringStep: undefined,
            ringCount: undefined,
            routeType: isRoute ? zone.routeType : undefined,
            prefab: isRoute ? this.cleanPrefab(zone.prefab) : undefined
        };
    },

    /** A prefab path that is safe inside a script, or '' when it is not one. */
    cleanPrefab(value) {
        const path = typeof value === 'string' ? value.trim().replace(/^"|"$/g, '').replace(/\\/g, '/') : '';
        if (!/^(\{[0-9a-f]{16}\})?(\$[\w ]+:)?[\w .()+\/-]{1,250}\.et$/i.test(path)) return '';
        // A suggested prefab is kept in one form, so the inspector shows its name.
        const plain = path.replace(/^\{[^}]*\}/, '');
        const isKnown = [this.TYPES, this.ROUTES].some(group => Object.values(group).some(({ prefabs }) => prefabs.includes(plain)));
        return isKnown ? plain : path;
    },

    prefabName(path) {
        return path.replace(/^.*[/}]/, '').replace(/\.et$/i, '').replace(/_/g, ' ');
    },

    /** Best guess for an entity whose marker is no longer on the map. */
    describePrefab(prefab) {
        const plain = String(prefab || '').replace(/^\{[^}]*\}/, '');
        const known = Object.keys(this.TYPES).find(type => this.TYPES[type].prefabs.includes(plain));
        const rules = [
            ['spawn', /spawn/i], ['air', /helicopter/i], ['armour', /BTR|LAV|BRDM/], ['vehicle', /vehicles\//i],
            ['recon', /recon/i], ['infantry', /groups\/|characters\//i], ['artillery', /mortar/i]
        ];
        const side = [['hostile', /USSR|OPFOR/], ['friendly', /_US(_|\.|$)|BLUFOR/], ['neutral', /FIA|INDFOR|CIV|Neutral/]]
            .find(([, pattern]) => pattern.test(plain));
        return {
            markerType: known || rules.find(([, pattern]) => pattern.test(plain))?.[0] || 'objective',
            affiliation: side?.[0] || 'unknown'
        };
    },

    /** Look of a new marker or route. The name counts per type: Spawn 1, Spawn 2. */
    newMarker(zones, markerType = 'objective', affiliation = 'friendly') {
        const name = this.nextName(zones, this.TYPES[markerType].label);
        return {
            name, labelText: name, markerType, affiliation, prefab: '',
            color: this.AFFILIATIONS[affiliation].color, fillOpacity: 1, borderOpacity: 1
        };
    },

    newRoute(zones, routeType = 'patrol') {
        const name = this.nextName(zones, this.ROUTES[routeType].label);
        return { name, labelText: name, routeType, prefab: '', color: '#ffffff' };
    },

    nextName(zones, label) {
        const names = new Set(zones.map(zone => zone.name));
        let number = 1;
        while (names.has(`${label} ${number}`)) number++;
        return `${label} ${number}`;
    }
};

window.MarkerCatalog = MarkerCatalog;
