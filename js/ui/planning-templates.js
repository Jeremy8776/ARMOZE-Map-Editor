/**
 * Markup for the planning windows. Kept apart from ui-templates.js, which is
 * near the file size limit.
 */
Object.assign(UITemplates, {
    TERRAIN_MODAL: `
        <div class="modal-overlay" id="terrainModal">
            <div class="modal planning-modal">
                <div class="modal-header">
                    <h2><i data-lucide="mountain"></i> Terrain</h2>
                    <button class="modal-close" id="btnCloseTerrain" aria-label="Close">&times;</button>
                </div>
                <div class="modal-body">
                    <div class="cal-step-quick">
                        <div class="cal-step-header"><span>Height Map</span></div>
                        <p class="modal-hint" id="terrainStatus" role="status"></p>
                        <div class="planning-row">
                            <button class="btn btn-secondary" id="btnImportTerrain">Import Height Map</button>
                            <button class="btn btn-secondary" id="btnRemoveTerrain">Remove</button>
                        </div>
                        <input type="file" id="terrainInput" accept=".asc,.png" hidden>
                        <p class="modal-hint">In the World Editor, open the Terrain Tool and choose Export height map. ASC keeps real heights. For a 16-bit PNG, ARMOZE asks for the lowest and highest point.</p>
                    </div>
                    <div class="cal-step-quick">
                        <div class="cal-step-header"><span>On the Map</span></div>
                        <label class="mod-check-row"><input type="checkbox" id="terrainContours"> Contour lines</label>
                        <div class="setting-row">
                            <label for="terrainInterval">Contour interval</label>
                            <select id="terrainInterval"></select>
                        </div>
                        <div class="setting-row">
                            <label for="terrainShading">Shading</label>
                            <select id="terrainShading">
                                <option value="none">None</option>
                                <option value="relief">Relief (light from the north-west)</option>
                                <option value="slope">Slope steepness</option>
                            </select>
                        </div>
                        <p class="modal-hint terrain-slopes" id="terrainSlopes"></p>
                        <div class="setting-row">
                            <label for="terrainStrength">Shading strength</label>
                            <input type="range" id="terrainStrength" min="5" max="100" step="5">
                        </div>
                    </div>
                    <div class="cal-step-quick">
                        <div class="cal-step-header"><span>Line of Sight</span></div>
                        <div class="setting-row">
                            <label>Height above ground in metres: observer, target</label>
                            <div class="offset-inputs">
                                <input type="number" id="terrainEye" min="0" max="500" step="0.1" aria-label="Observer height">
                                <input type="number" id="terrainTarget" min="0" max="500" step="0.1" aria-label="Target height">
                            </div>
                        </div>
                        <p class="modal-hint">Press I, then click the observer and the target. Trees and buildings are not in a height map, so they do not block the view.</p>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-primary" id="btnDoneTerrain">Done</button>
                </div>
            </div>
        </div>
    `,

    BRIEFING_MODAL: `
        <div class="modal-overlay" id="briefingModal">
            <div class="modal planning-modal briefing-modal">
                <div class="modal-header">
                    <h2><i data-lucide="presentation"></i> Briefing</h2>
                    <button class="modal-close" id="btnCloseBriefing" aria-label="Close">&times;</button>
                </div>
                <div class="modal-body briefing-body">
                    <div class="briefing-side">
                        <div class="setting-row">
                            <label for="briefingTitle">Briefing title</label>
                            <input type="text" id="briefingTitle" maxlength="120" placeholder="Operation name">
                        </div>
                        <div class="briefing-slides" id="briefingSlides" role="listbox" aria-label="Slides"></div>
                        <div class="planning-row">
                            <button class="btn btn-secondary" id="btnAddSlide">Add Slide</button>
                            <button class="btn btn-secondary" id="btnGroupSlides">Slide per Group</button>
                        </div>
                        <p class="modal-hint">A slide shows the layers and the part of the map you see now. Hide what does not belong to the phase, zoom in, then add a slide.</p>
                    </div>
                    <div class="briefing-main">
                        <canvas id="briefingPreview" aria-label="Preview of the slide"></canvas>
                        <div id="briefingFields">
                            <div class="setting-row">
                                <label for="slideTitle">Slide title</label>
                                <input type="text" id="slideTitle" maxlength="120">
                            </div>
                            <div class="setting-row">
                                <label for="slideNotes">Notes</label>
                                <textarea id="slideNotes" rows="4" maxlength="4000"></textarea>
                            </div>
                            <p class="modal-hint export-warning" id="slideNotesLong" role="status" hidden>These notes are too long for the slide. The end is cut off.</p>
                            <div class="planning-row">
                                <button class="btn btn-secondary" id="btnUpdateSlide" title="Use the layers and map view you see now">Update from Map</button>
                                <button class="btn btn-secondary" id="btnSlideUp">Move Up</button>
                                <button class="btn btn-secondary" id="btnSlideDown">Move Down</button>
                                <button class="btn btn-secondary" id="btnDeleteSlide">Delete</button>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <select id="briefingPaper" aria-label="Slide shape"></select>
                    <button class="btn btn-secondary" id="btnSaveSlide">Save Slide (PNG)</button>
                    <button class="btn btn-primary" id="btnSaveBriefing">Save All (PDF)</button>
                </div>
            </div>
        </div>
    `,

    TEMPLATES_MODAL: `
        <div class="modal-overlay" id="templatesModal">
            <div class="modal planning-modal templates-modal">
                <div class="modal-header">
                    <h2><i data-lucide="layout-template"></i> Mission Templates</h2>
                    <button class="modal-close" id="btnCloseTemplates" aria-label="Close">&times;</button>
                </div>
                <div class="modal-body templates-body">
                    <div class="templates-options">
                        <div class="setting-row">
                            <label for="templateType">Template</label>
                            <select id="templateType"></select>
                        </div>
                        <p class="modal-hint" id="templateDescription"></p>
                        <div id="templateOptions"></div>
                    </div>
                    <div class="templates-preview">
                        <canvas id="templatePreview" width="460" height="460" aria-label="Preview of the template on the map"></canvas>
                        <p class="modal-hint export-warning" id="templateProblem" role="status"></p>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-reset" id="btnCancelTemplate">Cancel</button>
                    <button class="btn btn-primary" id="btnApplyTemplate">Add to Map</button>
                </div>
            </div>
        </div>
    `
});
