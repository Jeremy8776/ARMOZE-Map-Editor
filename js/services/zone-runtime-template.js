/**
 * Zone Runtime Template
 *
 * The fixed Enforce source around the exported zone list: the zone class that
 * answers "is this position inside", and the game mode component that reports
 * players entering and leaving zones.
 *
 * Invariants:
 * - Containment uses the drawn shape on the X/Z plane, never an enclosing
 *   circle, and ignores height. The winding rule matches how the editor fills
 *   a polygon that crosses itself.
 * - A line has no area, so nothing is ever inside one.
 * - Enforce rules found by compiling in Workbench: no member may share a name
 *   with an engine type (hence m_), and a local is declared once per function
 *   because { } does not scope it.
 */
class ZoneRuntimeTemplate {
    static get zoneClass() {
        return `class ZoneDefinition {
    string m_sName; string m_sType; string m_sShape; ref array<vector> m_aPoints; vector m_vCenter; float m_fRadius; int m_iColor; float m_fOpacity;
    //! "plain", "patrol" or "phase" for a route drawn in ARMOZE, else empty.
    string m_sRoute;
    protected bool m_bHasBounds; protected vector m_vBoundsMin; protected vector m_vBoundsMax;
    void ZoneDefinition(string name, string type, string shape) { m_sName = name; m_sType = type; m_sShape = shape; m_aPoints = new array<vector>(); }

    //! Lines and routes have no area, so IsInside is always false for them.
    bool HasArea() {
        if (m_sShape == "circle") return m_fRadius > 0;
        return m_sShape != "line" && m_sShape != "polyline" && m_aPoints.Count() > 2;
    }

    //! True when the world position is inside the drawn shape. Height is ignored.
    bool IsInside(vector position) {
        if (!HasArea()) return false;

        float x = position[0];
        float z = position[2];
        if (m_sShape == "circle") {
            float dx = x - m_vCenter[0];
            float dz = z - m_vCenter[2];
            return dx * dx + dz * dz <= m_fRadius * m_fRadius;
        }

        if (!m_bHasBounds) UpdateBounds();
        if (x < m_vBoundsMin[0] || x > m_vBoundsMax[0] || z < m_vBoundsMin[2] || z > m_vBoundsMax[2]) return false;

        int winding = 0;
        vector a = m_aPoints[m_aPoints.Count() - 1];
        foreach (vector b : m_aPoints) {
            float side = (b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2]);
            if (a[2] <= z && b[2] > z && side > 0) winding++;
            if (a[2] > z && b[2] <= z && side < 0) winding--;
            a = b;
        }
        return winding != 0;
    }

    //! Quick reject for shapes with many points. Call again after editing m_aPoints.
    void UpdateBounds() {
        m_vBoundsMin = m_aPoints[0];
        m_vBoundsMax = m_aPoints[0];
        foreach (vector point : m_aPoints) {
            m_vBoundsMin[0] = Math.Min(m_vBoundsMin[0], point[0]);
            m_vBoundsMin[2] = Math.Min(m_vBoundsMin[2], point[2]);
            m_vBoundsMax[0] = Math.Max(m_vBoundsMax[0], point[0]);
            m_vBoundsMax[2] = Math.Max(m_vBoundsMax[2], point[2]);
        }
        m_bHasBounds = true;
    }
}

//! A mission marker. It is a position, not an area, so it is not one of the zones.
class ARMOZE_MarkerDefinition {
    string m_sName; string m_sType; string m_sSide; string m_sPrefab; vector m_vPosition;
    void ARMOZE_MarkerDefinition(string name, string type, string side, string prefab, vector position) {
        m_sName = name; m_sType = type; m_sSide = side; m_sPrefab = prefab; m_vPosition = position;
    }
}
`;
    }

    static get componentStart() {
        return `
//! Signature for the enter and leave events.
void ARMOZE_ZonePlayerMethod(int playerId, ZoneDefinition zone);
typedef func ARMOZE_ZonePlayerMethod;
typedef ScriptInvokerBase<ARMOZE_ZonePlayerMethod> ARMOZE_ZonePlayerInvoker;

[ComponentEditorProps(category: "Game Mode", description: "Manages map zones")]
class SCR_ZoneManagerComponentClass: SCR_BaseGameModeComponentClass {
}

//! Add this component to your game mode. This file is replaced on every export,
//! so keep your own code in another file and subscribe to the events:
//!   zoneManager.GetOnPlayerEnterZone().Insert(OnEnter); // void OnEnter(int playerId, ZoneDefinition zone)
class SCR_ZoneManagerComponent: SCR_BaseGameModeComponent {
    //! How often player positions are checked, in milliseconds.
    protected static const int PLAYER_CHECK_INTERVAL = 500;

    protected ref array<ref ZoneDefinition> m_Zones;
    protected ref array<ref ARMOZE_MarkerDefinition> m_Markers;
    protected ref map<int, ref array<int>> m_mPlayerZones = new map<int, ref array<int>>();
    protected ref ARMOZE_ZonePlayerInvoker m_OnPlayerEnterZone = new ARMOZE_ZonePlayerInvoker();
    protected ref ARMOZE_ZonePlayerInvoker m_OnPlayerLeaveZone = new ARMOZE_ZonePlayerInvoker();

    array<ref ZoneDefinition> GetZones() { return m_Zones; }

    //! Mission markers, with their height set to 0. Leave the type empty for all of them.
    array<ref ARMOZE_MarkerDefinition> GetMarkers(string type = "") {
        array<ref ARMOZE_MarkerDefinition> found = {};
        foreach (ARMOZE_MarkerDefinition marker : m_Markers) {
            if (type == "" || marker.m_sType == type) found.Insert(marker);
        }
        return found;
    }

    //! Server only. Called with the player id and the zone.
    ARMOZE_ZonePlayerInvoker GetOnPlayerEnterZone() { return m_OnPlayerEnterZone; }

    //! Server only. Also called when the player dies, loses their character or disconnects.
    ARMOZE_ZonePlayerInvoker GetOnPlayerLeaveZone() { return m_OnPlayerLeaveZone; }

    //! True when the position is inside any zone.
    bool IsInside(vector position) { return GetZoneAt(position) != null; }

    //! The zone at a position, or null. Where zones overlap, the one drawn on top wins.
    ZoneDefinition GetZoneAt(vector position) {
        for (int i = m_Zones.Count() - 1; i >= 0; i--) {
            if (m_Zones[i].IsInside(position)) return m_Zones[i];
        }
        return null;
    }

    override void OnPostInit(IEntity owner) {
        super.OnPostInit(owner);
        InitZones();
        if (GetGame().InPlayMode()) GetGame().GetCallqueue().CallLater(CheckPlayers, PLAYER_CHECK_INTERVAL, true);
    }

    override void OnDelete(IEntity owner) {
        if (GetGame() && GetGame().GetCallqueue()) GetGame().GetCallqueue().Remove(CheckPlayers);
        super.OnDelete(owner);
    }

    protected void CheckPlayers() {
        PlayerManager playerManager = GetGame().GetPlayerManager();
        if (!playerManager || !Replication.IsServer()) return;

        array<int> playerIds = {};
        playerManager.GetPlayers(playerIds);
        foreach (int playerId : playerIds) {
            UpdatePlayer(playerId, FindZonesOf(playerManager.GetPlayerControlledEntity(playerId)));
        }

        for (int i = m_mPlayerZones.Count() - 1; i >= 0; i--) {
            int knownId = m_mPlayerZones.GetKey(i);
            if (playerIds.Contains(knownId)) continue;
            UpdatePlayer(knownId, {});
            m_mPlayerZones.Remove(knownId);
        }
    }

    //! Indexes of every zone a living character stands in. Zones may overlap.
    protected array<int> FindZonesOf(IEntity entity) {
        array<int> found = {};
        if (!entity) return found;

        ChimeraCharacter character = ChimeraCharacter.Cast(entity);
        if (character && character.GetCharacterController() && character.GetCharacterController().IsDead()) return found;

        vector position = entity.GetOrigin();
        foreach (int index, ZoneDefinition zone : m_Zones) {
            if (zone.IsInside(position)) found.Insert(index);
        }
        return found;
    }

    protected void UpdatePlayer(int playerId, notnull array<int> current) {
        array<int> previous = m_mPlayerZones.Get(playerId);
        if (!previous) previous = {};
        m_mPlayerZones.Set(playerId, current);

        foreach (int left : previous) {
            if (!current.Contains(left)) m_OnPlayerLeaveZone.Invoke(playerId, m_Zones[left]);
        }
        foreach (int entered : current) {
            if (!previous.Contains(entered)) m_OnPlayerEnterZone.Invoke(playerId, m_Zones[entered]);
        }
    }

    protected void InitZones() {
        m_Zones = new array<ref ZoneDefinition>();
        m_Markers = new array<ref ARMOZE_MarkerDefinition>();
`;
    }

    static get componentEnd() {
        return `}\n`;
    }
}

window.ZoneRuntimeTemplate = ZoneRuntimeTemplate;
