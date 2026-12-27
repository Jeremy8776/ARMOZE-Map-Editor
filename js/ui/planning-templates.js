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
    `
});
