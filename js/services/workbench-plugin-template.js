/**
 * Workbench Plugin Template
 *
 * The fixed Enforce methods of the zone import plugin. WorkbenchPluginGenerator
 * emits the class header, constants and the zone list around them.
 *
 * Re-import invariants:
 * - Ownership is the entity name: <Zone>_ARMOZE_<map key>_<zone key>, plus
 *   _outline for the traced shape, _point for a marker and _wp<n> for a
 *   waypoint. Zones also need the right entity class. A copy made in the
 *   editor gets a different ending, so it is never treated as ours.
 * - Existing entities are changed in place. Deleting and recreating them would
 *   lose components, children and settings the modder added. The exception is
 *   a marker whose prefab changed, when nothing was added under the entity.
 * - A linked zone changes the modder's own entity, found by its exact name. It
 *   is never created, renamed or removed.
 * - Only entities of this map are removed, never one that has children, and
 *   nothing outside the open sub-scene is edited.
 * - Entities are looked up by name each time, because an edit can invalidate
 *   an IEntitySource held from before it.
 */
class WorkbenchPluginTemplate {
    static get methods() {
        return `	//! Record what earlier imports left in this world.
	protected void FindExisting()
	{
		int subScene = m_Api.GetCurrentSubScene();
		int count = m_Api.GetEditorEntityCount();
		for (int i = 0; i < count; i++)
		{
			IEntitySource source = m_Api.GetEditorEntity(i);
			if (!source)
				continue;

			string name = source.GetName();
			string key = GetZoneKey(name);
			if (key == "" || !IsExpectedClass(source, key))
				continue;

			if (source.GetSubScene() != subScene)
				m_aOtherSceneKeys.Insert(key);
			else if (!m_mExisting.Contains(key))
				m_mExisting.Insert(key, name);
		}
	}

	//! "<zone key>" plus the ending of the name, for a name this plugin made, else "".
	protected string GetZoneKey(string name)
	{
		// _ARMOZE_ + 8 character map key + _ + 8 character zone key + ending
		int start = name.LastIndexOf(NAME_MARK);
		int keyStart = start + NAME_MARK.Length() + 9;
		if (start < 1 || name.Length() < keyStart + 8 || !name.ContainsAt("_", keyStart - 1))
			return "";

		string key = name.Substring(keyStart, 8);
		if (name.Length() == keyStart + 8)
			return key;

		string ending = name.Substring(keyStart + 8, name.Length() - keyStart - 8);
		if (ending == OUTLINE_SUFFIX || ending == POINT_SUFFIX || IsWaypointEnding(ending))
			return key + ending;
		return "";
	}

	//! Only "_wp" and a number, so "_wp1_2", a copy made in the editor, is not ours.
	protected bool IsWaypointEnding(string ending)
	{
		if (!ending.StartsWith(WAYPOINT_SUFFIX) || ending.Length() == WAYPOINT_SUFFIX.Length())
			return false;
		string number = ending.Substring(WAYPOINT_SUFFIX.Length(), ending.Length() - WAYPOINT_SUFFIX.Length());
		return number.ToInt().ToString() == number;
	}

	//! Markers and waypoints come from any prefab, so only zones have a fixed class.
	protected bool IsExpectedClass(notnull IEntitySource source, string key)
	{
		if (key.EndsWith(OUTLINE_SUFFIX))
			return source.GetClassName() == OUTLINE_CLASS;
		if (key.Length() == 8)
			return source.GetClassName() == TRIGGER_CLASS;
		return true;
	}

	protected IEntitySource GetExisting(string key)
	{
		string name;
		if (!m_mExisting.Find(key, name))
			return null;
		return m_Api.FindEntityByName(name);
	}

	//! Create or update one zone. Pass no points for a circle.
	protected void ImportZone(string zoneName, string zoneKey, float x, float z, float radius, array<vector> points = null, bool closed = false)
	{
		string outlineKey = zoneKey + OUTLINE_SUFFIX;
		m_aImportedKeys.Insert(zoneKey);
		if (points)
			m_aImportedKeys.Insert(outlineKey);

		string name = zoneName + NAME_MARK + MAP_KEY + "_" + zoneKey;
		vector position;
		if (!FindPlace(name, zoneKey, x, z, position))
			return;

		bool isNew = !GetExisting(zoneKey);
		IEntitySource trigger = PlaceEntity(TRIGGER_CLASS, name, zoneKey, position);
		if (!trigger)
		{
			m_iSkipped++;
			return;
		}

		SetIfChanged(trigger, "SphereRadius", radius);
		if (isNew)
		{
			m_Api.SetVariableValue(trigger, null, "DrawShape", "1");
			m_iCreated++;
		}
		else
		{
			m_iUpdated++;
		}

		if (points)
			ImportOutline(name + OUTLINE_SUFFIX, outlineKey, points, closed);
	}

	//! The ground position for an entity, or false with a reason in the log.
	protected bool FindPlace(string name, string key, float x, float z, out vector position)
	{
		float y;
		if (m_aOtherSceneKeys.Contains(key))
		{
			Print("ARMOZE: " + name + " belongs to a parent scene and was left alone. Open that scene to update it.", LogLevel.WARNING);
		}
		else if (!m_Api.TryGetTerrainSurfaceY(x, z, y))
		{
			Print("ARMOZE: " + name + " lies outside the terrain, skipped.", LogLevel.WARNING);
		}
		else
		{
			position = Vector(x, y, z);
			return true;
		}

		m_iSkipped++;
		return false;
	}

	//! Place the prefab chosen for a marker.
	protected void ImportMarker(string markerName, string markerKey, float x, float z, string prefab)
	{
		string name = markerName + NAME_MARK + MAP_KEY + "_" + markerKey + POINT_SUFFIX;
		PlacePrefab(prefab, name, markerKey + POINT_SUFFIX, x, z);
	}

	//! A route is its line, plus one waypoint at each point when a prefab was chosen.
	protected void ImportRoute(string routeName, string routeKey, notnull array<vector> points, string waypointPrefab)
	{
		string name = routeName + NAME_MARK + MAP_KEY + "_" + routeKey;
		string outlineKey = routeKey + OUTLINE_SUFFIX;
		m_aImportedKeys.Insert(outlineKey);

		vector position;
		if (!FindPlace(name + OUTLINE_SUFFIX, outlineKey, points[0][0], points[0][2], position))
			return;

		bool isNew = !GetExisting(outlineKey);
		ImportOutline(name + OUTLINE_SUFFIX, outlineKey, points, false);
		if (isNew)
			m_iCreated++;
		else
			m_iUpdated++;

		if (waypointPrefab == "")
			return;
		foreach (int index, vector point : points)
		{
			string ending = WAYPOINT_SUFFIX + (index + 1).ToString();
			PlacePrefab(waypointPrefab, name + ending, routeKey + ending, point[0], point[2]);
		}
	}

	protected void PlacePrefab(string prefab, string name, string key, float x, float z)
	{
		m_aImportedKeys.Insert(key);
		vector position;
		if (!FindPlace(name, key, x, z, position))
			return;

		// A path without its {id} still finds the prefab, in the game or any loaded mod.
		// A path that is not found comes back unchanged.
		ResourceName resource = Workbench.GetResourceName(prefab);
		if (!resource.StartsWith("{"))
		{
			Print("ARMOZE: " + name + " was skipped, because this mod cannot find " + prefab, LogLevel.WARNING);
			m_iSkipped++;
			return;
		}

		IEntitySource source = GetExisting(key);
		if (source && GetPrefab(source) != resource)
		{
			if (HasAddedChildren(source))
			{
				Print("ARMOZE: " + name + " keeps its old prefab, because you added entities under it.", LogLevel.WARNING);
			}
			else
			{
				m_Api.DeleteEntity(source);
				m_mExisting.Remove(key);
			}
		}

		bool isNew = !m_mExisting.Contains(key);
		if (!PlaceEntity(resource, name, key, position))
			m_iSkipped++;
		else if (isNew)
			m_iCreated++;
		else
			m_iUpdated++;
	}

	protected ResourceName GetPrefab(notnull IEntitySource source)
	{
		BaseContainer prefab = source.GetAncestor();
		if (!prefab)
			return "";
		return prefab.GetResourceName();
	}

	//! A prefab can have children of its own. Only more than those means the modder added some.
	protected bool HasAddedChildren(notnull IEntitySource source)
	{
		BaseContainer prefab = source.GetAncestor();
		if (!prefab)
			return source.GetNumChildren() > 0;
		return source.GetNumChildren() > prefab.GetNumChildren();
	}

	//! Trace the drawn shape, because the trigger is only the sphere around it.
	protected void ImportOutline(string name, string key, notnull array<vector> points, bool closed)
	{
		array<vector> worldPoints = {};
		vector origin = vector.Zero;
		foreach (vector point : points)
		{
			float y;
			if (!m_Api.TryGetTerrainSurfaceY(point[0], point[2], y))
				continue;

			vector world = Vector(point[0], y, point[2]);
			worldPoints.Insert(world);
			origin = origin + world;
		}

		if (worldPoints.Count() < 2)
			return;

		bool isNew = !GetExisting(key);
		IEntitySource outline = PlaceEntity(OUTLINE_CLASS, name, key, origin / worldPoints.Count());
		if (!outline)
			return;

		if (isNew && closed)
			m_Api.SetVariableValue(outline, null, "IsClosed", "1");

		// Points are local to the entity, which a modder may have turned or parented.
		IEntity entity = m_Api.SourceToEntity(outline);
		if (!entity)
			return;
		foreach (int index, vector worldPoint : worldPoints)
			worldPoints[index] = entity.CoordToLocal(worldPoint);

		SetOutlinePoints(outline, worldPoints);
	}

	//! Existing points are moved, not replaced, so data attached to them survives.
	protected void SetOutlinePoints(notnull IEntitySource outline, notnull array<vector> localPoints)
	{
		int existing = 0;
		BaseContainerList current = outline.GetObjectArray("Points");
		if (current)
			existing = current.Count();

		m_Api.BeginEditSequence(outline);
		for (int extra = existing - 1; extra >= localPoints.Count(); extra--)
			m_Api.RemoveObjectArrayVariableMember(outline, null, "Points", extra);

		foreach (int index, vector localPoint : localPoints)
		{
			if (index >= existing)
				m_Api.CreateObjectArrayVariableMember(outline, null, "Points", "ShapePoint", index);
			m_Api.SetVariableValue(outline, { new ContainerIdPathEntry("Points", index) }, "Position", localPoint.ToString(false));
		}
		m_Api.EndEditSequence(outline);
	}

	//! Move our earlier entity to a world position, or create it there.
	protected IEntitySource PlaceEntity(string className, string name, string key, vector position)
	{
		IEntitySource source = GetExisting(key);
		if (!source)
		{
			source = m_Api.CreateEntity(className, name, m_Api.GetCurrentEntityLayerId(), null, position, vector.Zero);
			if (!source)
				Print("ARMOZE: could not create " + name + " (is the layer locked?)", LogLevel.ERROR);
			return source;
		}

		if (source.GetName() != name)
		{
			m_Api.RenameEntity(source, name);
			m_mExisting.Set(key, name);
			source = m_Api.FindEntityByName(name);
			if (!source)
				return null;
		}

		MoveEntity(source, position);
		return m_Api.FindEntityByName(name);
	}

	protected void MoveEntity(notnull IEntitySource source, vector position)
	{
		vector coords = position;
		BaseContainer parent = source.GetParent();
		if (parent && parent.ToEntitySource())
		{
			IEntity parentEntity = m_Api.SourceToEntity(parent.ToEntitySource());
			if (parentEntity)
				coords = parentEntity.CoordToLocal(position);
		}

		vector oldCoords;
		source.Get("coords", oldCoords);
		if (vector.Distance(oldCoords, coords) > 0.01)
			m_Api.SetVariableValue(source, null, "coords", coords.ToString(false));
	}

	//! The modder's own entity behind a linked zone, or null with a reason in the log.
	protected IEntitySource FindLinked(string name)
	{
		IEntitySource source = m_Api.FindEntityByName(name);
		if (!source)
			Print("ARMOZE: " + name + " is not in this world, so its zone was skipped.", LogLevel.WARNING);
		else if (source.GetSubScene() != m_Api.GetCurrentSubScene())
			Print("ARMOZE: " + name + " belongs to a parent scene and was left alone. Open that scene to update it.", LogLevel.WARNING);
		else
			return source;

		m_iSkipped++;
		return null;
	}

	protected void UpdateLinkedTrigger(string name, float x, float z, float radius)
	{
		IEntitySource source = FindLinked(name);
		if (!source)
			return;

		IEntity entity = m_Api.SourceToEntity(source);
		if (!entity)
			return;

		// Keep the height above ground that the modder gave it.
		vector old = entity.GetOrigin();
		float oldGround;
		float ground;
		if (vector.DistanceXZ(old, Vector(x, 0, z)) > 0.05 && m_Api.TryGetTerrainSurfaceY(old[0], old[2], oldGround) && m_Api.TryGetTerrainSurfaceY(x, z, ground))
		{
			MoveEntity(source, Vector(x, ground + old[1] - oldGround, z));
			source = m_Api.FindEntityByName(name);
		}
		if (source)
			SetIfChanged(source, "SphereRadius", radius);
		m_iUpdated++;
	}

	protected void UpdateLinkedShape(string name, notnull array<vector> points)
	{
		IEntitySource source = FindLinked(name);
		if (!source)
			return;

		ShapeEntity shape = ShapeEntity.Cast(m_Api.SourceToEntity(source));
		if (!shape)
			return;

		array<vector> local = {};
		array<vector> updated = {};
		shape.GetPointsPositions(local);
		bool changed = local.Count() != points.Count();
		foreach (int index, vector point : points)
		{
			// Points that did not move keep their exact position and height.
			if (index < local.Count() && vector.DistanceXZ(shape.CoordToParent(local[index]), point) < 0.05)
			{
				updated.Insert(local[index]);
				continue;
			}

			float y;
			if (!m_Api.TryGetTerrainSurfaceY(point[0], point[2], y))
				y = shape.GetOrigin()[1];
			updated.Insert(shape.CoordToLocal(Vector(point[0], y, point[2])));
			changed = true;
		}

		if (changed)
			SetOutlinePoints(source, updated);
		m_iUpdated++;
	}

	protected void SetIfChanged(notnull IEntitySource source, string key, float value)
	{
		float oldValue;
		if (source.Get(key, oldValue) && Math.AbsFloat(oldValue - value) < 0.01)
			return;
		m_Api.SetVariableValue(source, null, key, value.ToString());
	}

	//! Remove entities of this map whose zone is no longer in the export.
	protected void RemoveStale()
	{
		foreach (string key, string name : m_mExisting)
		{
			if (m_aImportedKeys.Contains(key) || !name.Contains(NAME_MARK + MAP_KEY + "_"))
				continue;

			IEntitySource source = m_Api.FindEntityByName(name);
			if (!source)
				continue;

			if (HasAddedChildren(source))
			{
				Print("ARMOZE: " + name + " is no longer on the map but has child entities, so it was kept.", LogLevel.WARNING);
				continue;
			}

			if (m_Api.DeleteEntity(source))
				m_iRemoved++;
		}
	}`;
    }
}

if (typeof window !== 'undefined') {
    window.WorkbenchPluginTemplate = WorkbenchPluginTemplate;
}
