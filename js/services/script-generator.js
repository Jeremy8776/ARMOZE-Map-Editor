/**
 * Script Generator Service
 * Handles generation of complex Enfusion and Workbench strings.
 */
class ScriptGenerator {
    /**
     * Generate EnfusionScript Manager Component
     */
    static generateEnfusionManager(zones, getEnfusionType, hexToInt, escapeString) {
        const timestamp = new Date().toISOString();
        let script = `// ============================================
// ARMOZE Zone Definitions (${timestamp})
// ============================================\n\n`;

        script += this.getEnfusionHeader();
        // Enforce does not scope locals to a { } block, so one variable is
        // declared here and reassigned per zone.
        if (zones.length > 0) script += `        ZoneDefinition zone;\n\n`;

        for (const zone of zones) {
            const typeName = getEnfusionType(zone.profileId);
            const colorInt = hexToInt(zone.color);
            const opacity = Number.isFinite(zone.opacity) ? zone.opacity : 1;

            script += `        // ${WorkbenchPluginGenerator.commentSafe(zone.name)}\n`;
            script += `        zone = new ZoneDefinition("${escapeString(zone.name)}", ${typeName}, "${zone.shape}");\n`;

            if (zone.shape === 'circle') {
                script += `        zone.m_vCenter = Vector(${zone.cx.toFixed(2)}, 0, ${zone.cy.toFixed(2)});\n`;
                script += `        zone.m_fRadius = ${zone.radius.toFixed(2)};\n`;
            } else if (zone.shape === 'rectangle') {
                const corners = [
                    { x: zone.x, y: zone.y },
                    { x: zone.x + zone.width, y: zone.y },
                    { x: zone.x + zone.width, y: zone.y + zone.height },
                    { x: zone.x, y: zone.y + zone.height }
                ];
                corners.forEach(point => {
                    script += `        zone.m_aPoints.Insert(Vector(${point.x.toFixed(2)}, 0, ${point.y.toFixed(2)}));\n`;
                });
            } else if (zone.shape === 'line') {
                script += `        zone.m_aPoints.Insert(Vector(${zone.x1.toFixed(2)}, 0, ${zone.y1.toFixed(2)}));\n`;
                script += `        zone.m_aPoints.Insert(Vector(${zone.x2.toFixed(2)}, 0, ${zone.y2.toFixed(2)}));\n`;
            } else if (zone.points) {
                zone.points.forEach(p => {
                    script += `        zone.m_aPoints.Insert(Vector(${p.x.toFixed(2)}, 0, ${p.y.toFixed(2)}));\n`;
                });
            }

            script += `        zone.m_iColor = ${colorInt};\n        zone.m_fOpacity = ${opacity.toFixed(2)};\n`;
            script += `        m_Zones.Insert(zone);\n\n`;
        }

        script += this.getEnfusionFooter();
        return script;
    }

    /**
     * Members carry the m_ prefix because Enforce rejects a variable named
     * after an engine type: plain `Shape` and `Color` stop the whole Game
     * script module from compiling.
     */
    static getEnfusionHeader() {
        return `class ZoneDefinition {
    string m_sName; string m_sType; string m_sShape; ref array<vector> m_aPoints; vector m_vCenter; float m_fRadius; int m_iColor; float m_fOpacity;
    void ZoneDefinition(string name, string type, string shape) { m_sName = name; m_sType = type; m_sShape = shape; m_aPoints = new array<vector>(); }
}\n
[ComponentEditorProps(category: "Game Mode", description: "Manages map zones")]
class SCR_ZoneManagerComponentClass: SCR_BaseGameModeComponentClass {
}

class SCR_ZoneManagerComponent: SCR_BaseGameModeComponent {
    protected ref array<ref ZoneDefinition> m_Zones;

    array<ref ZoneDefinition> GetZones() { return m_Zones; }

    override void OnPostInit(IEntity owner) {
        super.OnPostInit(owner);
        InitZones();
    }

    protected void InitZones() {
        m_Zones = new array<ref ZoneDefinition>();\n`;
    }

    static getEnfusionFooter() {
        return `    }\n}\n`;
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
