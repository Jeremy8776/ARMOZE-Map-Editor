/**
 * Workbench Plugin Template
 *
 * The fixed Enforce methods of the zone import plugin. WorkbenchPluginGenerator
 * emits the class header, constants and the zone list around them.
 *
 * Re-import invariants:
 * - Ownership is the entity name: <Zone>_ARMOZE_<map key>_<zone key>, plus
 *   _outline for the traced shape, and the entity class. A copy made in the
 *   editor gets a different ending, so it is never treated as ours.
 * - Existing entities are changed in place. Deleting and recreating them would
 *   lose components, children and settings the modder added.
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
			if (key == "" || source.GetClassName() != GetExpectedClass(name))
				continue;

			if (source.GetSubScene() != subScene)
				m_aOtherSceneKeys.Insert(key);
			else if (!m_mExisting.Contains(key))
				m_mExisting.Insert(key, name);
		}
	}

	//! "<zone key>" or "<zone key>_outline" for a name this plugin made, else "".
	protected string GetZoneKey(string name)
	{
		string kind = "";
		if (name.EndsWith(OUTLINE_SUFFIX))
		{
			kind = OUTLINE_SUFFIX;
			name = name.Substring(0, name.Length() - OUTLINE_SUFFIX.Length());
		}

		// _ARMOZE_ + 8 character map key + _ + 8 character zone key
		int start = name.Length() - NAME_MARK.Length() - 17;
		if (start < 1 || !name.ContainsAt(NAME_MARK, start) || !name.ContainsAt("_", name.Length() - 9))
			return "";

		return name.Substring(name.Length() - 8, 8) + kind;
	}

	protected string GetExpectedClass(string name)
	{
		if (name.EndsWith(OUTLINE_SUFFIX))
			return OUTLINE_CLASS;
		return TRIGGER_CLASS;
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
		if (m_aOtherSceneKeys.Contains(zoneKey))
		{
			Print("ARMOZE: " + name + " belongs to a parent scene and was left alone. Open that scene to update it.", LogLevel.WARNING);
			m_iSkipped++;
			return;
		}

		float y;
		if (!m_Api.TryGetTerrainSurfaceY(x, z, y))
		{
			Print("ARMOZE: " + name + " lies outside the terrain, skipped.", LogLevel.WARNING);
			m_iSkipped++;
			return;
		}

		bool isNew = !GetExisting(zoneKey);
		IEntitySource trigger = PlaceEntity(TRIGGER_CLASS, name, zoneKey, Vector(x, y, z));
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

			if (source.GetNumChildren() > 0)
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
