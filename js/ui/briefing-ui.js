/**
 * Briefing UI
 *
 * The Briefing window: add slides from the map, order them, write notes, and
 * save the slides. The briefing belongs to the open tab and is saved in the
 * project.
 */
class BriefingUI {
    constructor(app) {
        this.app = app;
        this.renderer = new BriefingRenderer(app);
        this.index = 0;
    }

    init() {
        const ids = {
            modal: 'briefingModal', title: 'briefingTitle', list: 'briefingSlides', preview: 'briefingPreview', fields: 'briefingFields',
            slideTitle: 'slideTitle', notes: 'slideNotes', notesLong: 'slideNotesLong', paper: 'briefingPaper',
            up: 'btnSlideUp', down: 'btnSlideDown', savePng: 'btnSaveSlide', savePdf: 'btnSaveBriefing'
        };
        for (const [key, id] of Object.entries(ids)) this[key] = document.getElementById(id);
        this.paper.innerHTML = Object.entries(BriefingLayout.PAPERS)
            .map(([key, { label }]) => `<option value="${key}">${label}</option>`).join('');

        const click = (id, task) => document.getElementById(id).addEventListener('click', task);
        click('btnOpenBriefing', () => this.show());
        click('btnCloseBriefing', () => this.hide());
        click('btnAddSlide', () => this.addSlide());
        click('btnGroupSlides', () => this.addGroupSlides());
        click('btnUpdateSlide', () => this.updateSlide());
        click('btnSlideUp', () => this.move(-1));
        click('btnSlideDown', () => this.move(1));
        click('btnDeleteSlide', () => this.removeSlide());
        click('btnSaveSlide', () => this.save('png'));
        click('btnSaveBriefing', () => this.save('pdf'));
        this.modal.addEventListener('click', event => { if (event.target === this.modal) this.hide(); });
        this.list.addEventListener('click', event => {
            const row = event.target.closest('[data-slide]');
            if (row) this.select(Number(row.dataset.slide));
        });
        this.title.addEventListener('input', () => this.edit(() => { this.briefing.title = this.title.value; }));
        this.slideTitle.addEventListener('input', () => this.edit(() => {
            this.slide.title = this.slideTitle.value;
            this.renderList();
        }));
        this.notes.addEventListener('input', () => this.edit(() => { this.slide.notes = this.notes.value; }));
        this.paper.addEventListener('change', () => this.schedulePreview());
    }

    get notifications() { return this.app.notificationService; }
    get tab() { return this.app.tabManager.getActiveTab(); }
    get slide() { return this.briefing.slides[this.index]; }

    show() {
        if (!this.app.core.mapImage || !this.tab) {
            this.notifications.showToast('Open a map first.', 'error');
            return;
        }
        this.briefing = this.tab.briefing ||= BriefingModel.empty();
        this.index = Math.min(this.index, Math.max(this.briefing.slides.length - 1, 0));
        this.title.value = this.briefing.title;
        this.modal.classList.add('visible');
        this.refresh();
    }

    hide() { this.modal.classList.remove('visible'); }

    /** Change the briefing: the project then has unsaved work. */
    edit(change) {
        change();
        const { tabManager, sessionRecovery } = this.app;
        tabManager.markActiveTabDirty();
        sessionRecovery.recordActiveMap();
        this.schedulePreview();
    }

    select(index) {
        this.index = index;
        this.refresh();
    }

    layers() { return this.app.layerOrderService.getLayers(); }

    hasRoom(count) {
        if (this.briefing.slides.length + count <= BriefingModel.MAX_SLIDES) return true;
        this.notifications.showToast(`A briefing can have ${BriefingModel.MAX_SLIDES} slides.`, 'error');
        return false;
    }

    addSlide() {
        if (!this.hasRoom(1)) return;
        const { slides } = this.briefing;
        this.edit(() => slides.push(BriefingModel.capture(this.layers(), this.app.core, slides.length ? `Phase ${slides.length}` : 'Overview')));
        this.select(slides.length - 1);
        this.slideTitle.select();
    }

    addGroupSlides() {
        const added = BriefingModel.fromGroups(this.layers());
        if (!added.length) {
            this.notifications.showToast('There are no layer groups. Select zones and press Ctrl+G to group them.', 'error');
            return;
        }
        if (!this.hasRoom(added.length)) return;
        const first = this.briefing.slides.length;
        this.edit(() => this.briefing.slides.push(...added));
        this.select(first);
    }

    updateSlide() {
        const { layers, view } = BriefingModel.capture(this.layers(), this.app.core, '');
        this.edit(() => Object.assign(this.slide, { layers, view }));
        this.notifications.showToast('The slide now shows what is on the map.', 'success');
    }

    move(step) {
        const { slides } = this.briefing;
        const target = this.index + step;
        if (target < 0 || target >= slides.length) return;
        this.edit(() => slides.splice(target, 0, ...slides.splice(this.index, 1)));
        this.select(target);
    }

    async removeSlide() {
        const { slide } = this;
        const ok = await this.notifications.showConfirm(`Delete the slide "${slide.title || 'Untitled'}"? The zones stay on the map.`, {
            title: 'Delete Slide?', confirmLabel: 'Delete', tone: 'danger'
        });
        const at = this.briefing.slides.indexOf(slide);
        if (!ok || at === -1) return;
        this.edit(() => this.briefing.slides.splice(at, 1));
        this.select(Math.max(0, Math.min(at, this.briefing.slides.length - 1)));
    }

    // ==================== WINDOW ====================

    refresh() {
        const { slide } = this;
        this.renderList();
        this.fields.hidden = !slide;
        this.preview.hidden = !slide;
        this.savePng.disabled = !slide;
        this.savePdf.disabled = !slide;
        if (!slide) return;
        this.slideTitle.value = slide.title;
        this.notes.value = slide.notes;
        this.up.disabled = this.index === 0;
        this.down.disabled = this.index === this.briefing.slides.length - 1;
        this.schedulePreview();
    }

    renderList() {
        this.list.innerHTML = this.briefing.slides.map((slide, index) => `
            <button type="button" class="briefing-slide" role="option" data-slide="${index}" aria-selected="${index === this.index}">
                <b>${index + 1}</b><span>${Utils.escapeHtml(slide.title || 'Untitled')}</span>
            </button>`).join('') || '<div class="empty-state"><p>No slides yet</p></div>';
    }

    /** Typing changes the slide many times, so draw at most once a frame. */
    schedulePreview() {
        if (this.previewPending) return;
        this.previewPending = true;
        requestAnimationFrame(() => {
            this.previewPending = false;
            if (!this.slide || !this.modal.classList.contains('visible')) return;
            const canvas = this.draw(this.index, 1);
            this.preview.width = canvas.width;
            this.preview.height = canvas.height;
            this.preview.getContext('2d').drawImage(canvas, 0, 0);
            this.notesLong.hidden = this.renderer.notesFit(this.slide, this.paper.value);
        });
    }

    draw(index, pixels) {
        const { briefing } = this;
        return this.renderer.render({
            briefing, slide: briefing.slides[index], number: index + 1, total: briefing.slides.length,
            paper: this.paper.value, date: new Date().toLocaleDateString('en-GB')
        }, pixels);
    }

    // ==================== FILES ====================

    static fileName(title, suffix) {
        const clean = String(title || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80);
        return `${clean || 'briefing'}${suffix}`;
    }

    async save(format) {
        const { briefing } = this;
        try {
            if (format === 'png') {
                Utils.downloadCanvas(this.draw(this.index, 2), BriefingUI.fileName(briefing.title, ` ${this.index + 1}.png`));
                return;
            }
            const pages = [];
            for (let index = 0; index < briefing.slides.length; index++) {
                const canvas = this.draw(index, 2);
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
                if (!blob) throw new Error('A slide could not be drawn.');
                // A4 is 842 points wide. A screen slide has the same width.
                const width = 842;
                pages.push({
                    jpeg: new Uint8Array(await blob.arrayBuffer()), pixelWidth: canvas.width, pixelHeight: canvas.height,
                    width, height: Math.round(width * canvas.height / canvas.width)
                });
            }
            Utils.downloadFile(PdfWriter.write(pages, briefing.title || 'Briefing'), BriefingUI.fileName(briefing.title, '.pdf'), 'application/pdf');
        } catch (error) {
            await this.notifications.showAlert(error?.message || 'Could not save the briefing.', { title: 'Save Failed', tone: 'danger' });
        }
    }
}

window.BriefingUI = BriefingUI;
