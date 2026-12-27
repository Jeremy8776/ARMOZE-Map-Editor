/**
 * Script Generator Service
 * Handles generation of complex Enfusion and Workbench strings.
 */
class ScriptGenerator {
    /**
     * Generate EnfusionScript Manager Component
     */
    static generateEnfusionManager(zones, getEnfusionType, hexToInt, escapeString, { coordinateSystem, calibrated } = {}) {
        const timestamp = new Date().toISOString();
        let script = `// ============================================
// ARMOZE Zone Definitions (${timestamp})
${this.mapNote(coordinateSystem, calibrated)}// ============================================\n\n`;

        script += this.getEnfusionHeader();
        script += zones.map((zone, index) => `        InitZone${index}();\n`).join('');
        script += '    }\n';
        zones.forEach((zone, index) => {
            script += this.emitZone(zone, index, getEnfusionType, hexToInt, escapeString);
        });
        script += this.getEnfusionFooter();
        return script;
    }

    /** Which map scale the numbers below were made with. */
    static mapNote(coordinateSystem, calibrated) {
        if (!coordinateSystem) return '';
        const { scale, originX, originZ } = coordinateSystem;
        const warning = calibrated ? '' : '\n// WARNING: the map was not calibrated. 1 pixel was treated as 1 metre.';
        return `// Map scale ${scale} metres per pixel, origin ${originX}, ${originZ}${warning}\n`;
    }

    /** One method per zone: Enforce limits the number of instructions in a function. */
    static emitZone(zone, index, getEnfusionType, hexToInt, escapeString) {
        const method = `InitZone${index}`;
        const opacity = Number.isFinite(zone.opacity) ? zone.opacity : 1;
        const isCircle = zone.shape === 'circle';
        const outline = isCircle ? [] : WorkbenchPluginGenerator.outlinePoints(zone) || [];
        const points = WorkbenchPluginGenerator.emitPoints(method, 'zone.m_aPoints', outline, '    ');

        let script = `\n    //! ${WorkbenchPluginGenerator.commentSafe(zone.name)}\n    protected void ${method}() {\n`;
        script += `        ZoneDefinition zone = new ZoneDefinition("${escapeString(zone.name)}", ${getEnfusionType(zone.profileId)}, "${zone.shape}");\n`;
        if (isCircle) {
            script += `        zone.m_vCenter = Vector(${zone.cx.toFixed(2)}, 0, ${zone.cy.toFixed(2)});\n`;
            script += `        zone.m_fRadius = ${zone.radius.toFixed(2)};\n`;
        }
        script += points.body;
        script += `        zone.m_iColor = ${hexToInt(zone.color)};\n        zone.m_fOpacity = ${opacity.toFixed(2)};\n`;
        script += `        m_Zones.Insert(zone);\n    }\n`;
        return script + points.methods;
    }

    /** Everything before the zone list. See ZoneRuntimeTemplate. */
    static getEnfusionHeader() {
        return ZoneRuntimeTemplate.zoneClass + ZoneRuntimeTemplate.componentStart;
    }

    static getEnfusionFooter() {
        return ZoneRuntimeTemplate.componentEnd;
    }

    /**
     * Generate Workbench Plugin Script.
     * Delegates to WorkbenchPluginGenerator, which emits a self-contained
     * plugin against the documented WorldEditorAPI.
     */
    static generateWorkbenchPlugin(zones, options = {}) {
        return WorkbenchPluginGenerator.generate(zones, options);
    }
}

window.ScriptGenerator = ScriptGenerator;
