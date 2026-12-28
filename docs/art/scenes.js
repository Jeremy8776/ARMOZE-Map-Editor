/**
 * What the README pictures show. Runs inside the editor page, after the map is
 * open, and only makes normal zones, as a user would.
 *
 * All positions are pixels of the made-up map in terrain.js (6016 x 6016, 2 m
 * per pixel). The operation is made up too.
 */
window.ArtScenes = {
    /** Letters on a grid 100 high. A slit joins each hole to the outside, because a zone cannot have a hole. */
    LETTERS: {
        A: [80, [0, 100, 0, 20, 20, 0, 37, 0, 37, 24, 24, 24, 24, 50, 56, 50, 56, 24, 43, 24, 43, 0, 60, 0, 80, 20, 80, 100, 56, 100, 56, 72, 24, 72, 24, 100]],
        R: [80, [0, 0, 60, 0, 80, 20, 80, 46, 68, 58, 80, 70, 80, 100, 56, 100, 56, 78, 46, 68, 24, 68, 24, 100, 0, 100, 0, 38, 24, 38, 24, 46, 56, 46, 56, 24, 24, 24, 24, 32, 0, 32]],
        M: [100, [0, 100, 0, 0, 24, 0, 50, 34, 76, 0, 100, 0, 100, 100, 76, 100, 76, 40, 50, 73, 24, 40, 24, 100]],
        O: [80, [20, 0, 37, 0, 37, 24, 24, 24, 24, 76, 56, 76, 56, 24, 43, 24, 43, 0, 60, 0, 80, 20, 80, 80, 60, 100, 20, 100, 0, 80, 0, 20]],
        Z: [80, [0, 0, 80, 0, 80, 26, 34, 76, 80, 76, 80, 100, 0, 100, 0, 74, 46, 24, 0, 24]],
        E: [76, [0, 0, 76, 0, 76, 24, 24, 24, 24, 38, 62, 38, 62, 62, 24, 62, 24, 76, 76, 76, 76, 100, 0, 100]]
    },

    clear() {
        app.zoneManager.selectZone(null);
        app.zoneManager.zones = [];
        app.zoneListUI.updateZoneList();
    },

    add(shape, fields) {
        const { name } = fields;
        const zone = app.zoneManager.buildZone(shape, { profileId: 'custom', labelText: name, ...fields });
        app.zoneManager.zones.push(zone);
        app.layerOrderService.placeLayerOnTop('zone', zone.id, { render: false });
        return zone;
    },

    points(...values) {
        return Array.from({ length: values.length / 2 }, (_, i) => ({ x: values[i * 2], y: values[i * 2 + 1] }));
    },

    /** The name of the app as six zones. The O is selected, so its points show. */
    banner() {
        this.clear();
        const { core } = app;
        core.canvas.width = 1600;
        core.canvas.height = 600;
        core.centerOn({ x: 3000, y: 2360 }, 0.62);
        const size = 2.45;
        const gap = 17;
        const word = [...'ARMOZE'];
        const total = word.reduce((sum, letter) => sum + this.LETTERS[letter][0] + gap, -gap) * size;
        let left = (1600 - total) / 2;
        for (const letter of word) {
            const [width, values] = this.LETTERS[letter];
            const at = left;
            const points = this.points(...values).map(({ x, y }) => core.screenToMap(at + x * size, 96 + y * size));
            const isPicked = letter === 'O';
            const zone = this.add('polygon', {
                name: letter, showLabel: false, points, borderWidth: 3, fillOpacity: 0.9,
                color: isPicked ? '#ff7a00' : '#10201a'
            });
            if (isPicked) app.zoneManager.selectZone(zone.id);
            left += (width + gap) * size;
        }
        const line = core.screenToMap(800, 487);
        this.add('circle', {
            name: 'Draw it on the map. Play it in your game.', cx: line.x, cy: line.y, radius: 1, fillOpacity: 0, borderOpacity: 0,
            labelFontSize: 40, labelBold: true, labelBgColor: '#10201a', labelBgOpacity: 0.9
        });
        app.render();
        return core.canvas.toDataURL();
    },

    /** A small attack in three layer groups. */
    operation() {
        this.clear();
        app.core.resize();
        const blue = '#0057d9';
        const red = '#d81e2c';
        const marker = (name, cx, cy, markerType, affiliation, group, more) => this.add('marker', {
            name, cx, cy, markerType, affiliation, group, color: MarkerCatalog.AFFILIATIONS[affiliation].color,
            fillOpacity: 1, borderOpacity: 1, showLabel: false, ...more
        });
        const defence = 'Defence';
        const assault = 'Assault';
        const support = 'Support';
        this.add('circle', { name: 'East Base', cx: 4330, cy: 1660, radius: 330, color: red, style: 'dashed', fillOpacity: 0.22, group: defence, labelOffsetY: -330 });
        marker('East HQ', 4330, 1660, 'hq', 'hostile', defence);
        marker('Armour Reserve', 3950, 2010, 'armour', 'hostile', defence);
        const wood = this.add('polygon', {
            name: 'Objective Fox', color: red, fillPattern: 'diagonal_right', fillOpacity: 0.55, patternDensity: 26, patternThickness: 2, group: defence,
            points: this.points(2620, 2030, 2900, 1880, 3260, 1960, 3520, 2130, 3480, 2400, 3210, 2590, 2860, 2520, 2590, 2310)
        });
        this.add('polyline', {
            name: 'Wood Patrol', routeType: 'patrol', color: red, showLabel: false, group: defence, borderWidth: 3,
            points: this.points(2740, 1780, 3330, 1800, 3700, 2110, 3640, 2560)
        });
        this.add('circle', { name: 'West Base', cx: 1660, cy: 2780, radius: 330, color: blue, style: 'dashed', fillOpacity: 0.22, group: assault, labelOffsetY: -330 });
        marker('West Spawn', 1660, 2780, 'spawn', 'friendly', assault, { prefab: 'Prefabs/MP/Spawning/SpawnPoint_US.et' });
        this.add('polyline', {
            name: 'Phase Line Amber', routeType: 'phase', color: '#b36b00', group: assault, borderWidth: 4,
            points: this.points(2330, 1720, 2280, 2200, 2370, 2650, 2560, 3050)
        });
        for (const [name, values] of [
            ['Axis North', [1960, 2620, 2180, 2330, 2560, 2170]], ['Axis South', [1990, 2890, 2450, 2860, 2830, 2620]]
        ]) this.add('polyline', { name, routeType: 'patrol', color: blue, group: assault, borderWidth: 5, points: this.points(...values), showLabel: false });
        marker('First Squad', 2160, 2100, 'infantry', 'friendly', assault);
        marker('Second Squad', 2600, 2960, 'infantry', 'friendly', assault);
        marker('Mortars', 3230, 3110, 'artillery', 'friendly', support, { ringStep: 500, ringCount: 2 });
        marker('Aid Post', 2030, 3230, 'medical', 'friendly', support);
        app.core.centerOn({ x: 3370, y: 2400 }, 0.34);
        app.layerOrderService.ensureLayerOrders({ persist: true });
        app.zoneListUI.updateZoneList();
        app.updateUI();
        return wood.id;
    },

    /** One slide of the operation above. */
    slide() {
        app.zoneManager.selectZone(null);
        const { briefingUI: ui, tabManager } = app;
        const slide = BriefingModel.capture(ui.layers(), app.core, 'Phase 2: take the wood');
        slide.view = { x: 1250, y: 1230, width: 3500, height: 2150 };
        slide.notes = 'Two squads cross Phase Line Amber together.\nMortars cover the south edge.\nHold the wood until the armour turns back.';
        ui.briefing = tabManager.getActiveTab().briefing = { title: 'Operation Paper Fox', slides: [slide] };
        return ui.draw(0, 1.5).toDataURL();
    },

    /** The layout as the Mission Templates window shows it. */
    template(type) {
        const { templatesUI: ui, core } = app;
        ui.show();
        ui.type.value = type;
        ui.showType();
        ui.preview.width = 640;
        ui.preview.height = 640;
        core.centerOn({ x: 3008, y: 3008 });
        ui.refresh();
        const picture = ui.preview.toDataURL();
        ui.hide();
        return picture;
    }
};
