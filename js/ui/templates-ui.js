/**
 * Templates UI
 *
 * The Mission Templates window. It shows the layout on the map while the
 * options change, then adds exactly what was shown as one undo step.
 */
class TemplatesUI {
    constructor(app) {
        this.app = app;
        this.plan = null;
    }

    init() {
        const ids = {
            modal: 'templatesModal', type: 'templateType', description: 'templateDescription', options: 'templateOptions',
            preview: 'templatePreview', problem: 'templateProblem', apply: 'btnApplyTemplate'
        };
        for (const [key, id] of Object.entries(ids)) this[key] = document.getElementById(id);
        this.type.innerHTML = Object.entries(MissionTemplates.TYPES)
            .map(([key, { label }]) => `<option value="${key}">${label}</option>`).join('');
        const click = (id, task) => document.getElementById(id).addEventListener('click', task);
        click('btnOpenTemplates', () => this.show());
        click('btnCloseTemplates', () => this.hide());
        click('btnCancelTemplate', () => this.hide());
        this.apply.addEventListener('click', () => this.addToMap());
        this.modal.addEventListener('click', event => { if (event.target === this.modal) this.hide(); });
        this.type.addEventListener('change', () => this.showType());
        this.options.addEventListener('input', () => this.refresh());
    }

    show() {
        if (!this.app.core.mapImage) {
            this.app.notificationService.showToast('Open a map first.', 'error');
            return;
        }
        this.modal.classList.add('visible');
        this.showType();
    }

    hide() { this.modal.classList.remove('visible'); }

    showType() {
        const { core, coordinateSystem } = this.app;
        const { description, options } = MissionTemplates.TYPES[this.type.value];
        const side = Math.min(core.mapWidth, core.mapHeight) * coordinateSystem.getSettings().scale;
        const values = MissionTemplates.defaults(this.type.value, side);
        this.description.textContent = description;
        this.options.innerHTML = Object.entries(options).map(([key, { label, min, max }]) => `
            <div class="setting-row">
                <label for="template-${key}">${label}</label>
                <input type="number" id="template-${key}" data-option="${key}" min="${min}" max="${max}" value="${values[key]}">
            </div>`).join('');
        this.refresh();
    }

    values() {
        return Object.fromEntries(Array.from(this.options.querySelectorAll('[data-option]'), input => [input.dataset.option, input.value]));
    }

    /** Work out the layout again. The random part stays as it was shown until an option changes. */
    refresh() {
        const { core, coordinateSystem } = this.app;
        this.plan = null;
        let problem = '';
        try {
            this.plan = MissionTemplates.build(this.type.value, this.values(), {
                centre: core.screenToMap(core.canvas.width / 2, core.canvas.height / 2),
                map: { width: core.mapWidth, height: core.mapHeight },
                scale: coordinateSystem.getSettings().scale
            });
            if (!this.plan.fits) problem = 'This is larger than the map. Parts will be outside it.';
        } catch (error) {
            problem = error.message;
        }
        this.problem.textContent = problem;
        this.apply.disabled = !this.plan;
        this.drawPreview();
    }

    drawPreview() {
        const { core, renderer, coordinateSystem } = this.app;
        const { width, height } = this.preview;
        const ctx = this.preview.getContext('2d');
        const scale = Math.min(width / core.mapWidth, height / core.mapHeight);
        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.translate((width - core.mapWidth * scale) / 2, (height - core.mapHeight * scale) / 2);
        ctx.scale(scale, scale);
        ctx.drawImage(core.mapImage, 0, 0, core.mapWidth, core.mapHeight);
        for (const { shape, fields } of this.plan?.parts || []) {
            ctx.save();
            ZoneShapePainter.draw(ctx, { ...fields, shape }, {
                unit: 0.6 / scale, metresPerPixel: coordinateSystem.getSettings().scale,
                createPattern: (...args) => renderer.createZonePattern(...args)
            });
            ctx.restore();
        }
        ctx.restore();
    }

    addToMap() {
        const { plan, app } = this;
        if (!plan) return;
        const { zoneManager, layerOrderService, layerActions } = app;
        const { label } = MissionTemplates.TYPES[this.type.value];
        const group = layerActions.freeGroupName(label);
        const added = plan.parts.map(({ shape, fields }) => {
            const zone = zoneManager.buildZone(shape, { ...fields, group });
            zoneManager.zones.push(zone);
            layerOrderService.placeLayerOnTop('zone', zone.id, { render: false });
            return zone.id;
        });
        zoneManager.saveToStorage();
        app.toolManager.setTool('select');
        app.toolbarUI.setActiveTool('select');
        zoneManager.selectZones(added);
        app.commitEdit();
        app.zoneListUI.updateZoneList();
        app.updateUI();
        this.hide();
        app.notificationService.showToast(`${label} added: ${added.length} layers in one group. Drag it into place.`, 'success', 4000);
    }
}

window.TemplatesUI = TemplatesUI;
