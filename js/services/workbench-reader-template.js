/**
 * Workbench Reader Template
 *
 * A fixed Workbench plugin that writes the triggers and shapes of the open
 * world to a file ARMOZE can read. It holds no zone data, so it only has to be
 * sent to a mod once. WorldZoneReader is the other half.
 *
 * Invariants:
 * - It never changes the world.
 * - With a selection it writes the selected triggers and shapes. Without one
 *   it writes every trigger and marker, but only shapes ARMOZE made: a finished terrain
 *   has hundreds of roads, forests and power lines that are also shapes.
 * - All positions are world metres, whatever the entity is parented to.
 */
class WorkbenchReaderTemplate {
    static get FORMAT() { return 'armoze-world-zones'; }
    static get FILE_NAME() { return 'ARMOZE_WorldZones.json'; }

    static get source() {
        return `// =============================================================
// ARMOZE zone reader plugin
//
// Place this file in your mod under Scripts/WorkbenchGame/ and
// run it from the World Editor: Plugins > ARMOZE: Read Zones.
// Then use Read Zones from Workbench in ARMOZE.
// It writes the triggers and ARMOZE outlines of the open world to
// a file, or only the selected triggers and shapes if you have
// selected any. It does not change the world.
// =============================================================

#ifdef WORKBENCH
[WorkbenchPluginAttribute(
	name: "ARMOZE: Read Zones",
	description: "Write triggers and shapes to a file that ARMOZE can read.",
	wbModules: { "WorldEditor" },
	awesomeFontCode: 0xF56E)]
class ARMOZE_ReadZonesPlugin : WorkbenchPlugin
{
	protected static const string OUTPUT_FILE = "$profile:${this.FILE_NAME}";
	protected static const string NAME_MARK = "_ARMOZE_";
	protected static const string POINT_SUFFIX = "_point";

	protected ref FileHandle m_File;
	protected int m_iWritten;

	override void Run()
	{
		WorldEditor worldEditor = Workbench.GetModule(WorldEditor);
		if (!worldEditor || !worldEditor.GetApi())
		{
			Print("ARMOZE: open a world in the World Editor first.", LogLevel.ERROR);
			return;
		}

		WorldEditorAPI api = worldEditor.GetApi();
		if (api.IsPrefabEditMode() || api.IsGameMode())
		{
			Print("ARMOZE: leave prefab edit or game mode before reading zones.", LogLevel.ERROR);
			return;
		}

		m_File = FileIO.OpenFile(OUTPUT_FILE, FileMode.WRITE);
		if (!m_File)
		{
			Print("ARMOZE: could not write " + OUTPUT_FILE, LogLevel.ERROR);
			return;
		}

		m_iWritten = 0;
		array<IEntitySource> sources = {};
		int selected = api.GetSelectedEntitiesCount();
		for (int i = 0; i < selected; i++)
		{
			IEntitySource selectedSource = api.GetSelectedEntity(i);
			if (selectedSource && GetKind(selectedSource) != "")
				sources.Insert(selectedSource);
		}

		bool isSelection = sources.Count() > 0;
		if (!isSelection)
		{
			int count = api.GetEditorEntityCount();
			for (int n = 0; n < count; n++)
			{
				IEntitySource source = api.GetEditorEntity(n);
				if (!source)
					continue;

				string kind = GetKind(source);
				if (kind == "trigger" || kind == "point" || (kind == "shape" && source.GetName().Contains(NAME_MARK)))
					sources.Insert(source);
			}
		}

		string worldPath;
		api.GetWorldPath(worldPath);
		vector boundsMin;
		vector boundsMax;
		worldEditor.GetTerrainBounds(boundsMin, boundsMax);

		m_File.WriteLine("{");
		m_File.WriteLine("\\"format\\": \\"${this.FORMAT}\\", \\"version\\": 1,");
		m_File.WriteLine("\\"world\\": " + Quote(worldPath) + ", \\"selection\\": " + isSelection.ToString() + ",");
		m_File.WriteLine("\\"terrain\\": [" + Pair(boundsMin) + ", " + Pair(boundsMax) + "],");
		m_File.WriteLine("\\"entities\\": [");
		foreach (IEntitySource found : sources)
			WriteEntity(api, found);
		m_File.WriteLine("]");
		m_File.WriteLine("}");
		m_File.Close();
		m_File = null;

		Print(string.Format("ARMOZE: %1 triggers, markers and shapes written. Now choose Read Zones from Workbench in ARMOZE.", m_iWritten), LogLevel.NORMAL);
	}

	protected string GetKind(notnull IEntitySource source)
	{
		// A marker can be any prefab, also one that is a trigger, so look at the name first.
		string name = source.GetName();
		if (name.Contains(NAME_MARK) && name.EndsWith(POINT_SUFFIX))
			return "point";

		typename type = source.GetClassName().ToType();
		if (!type)
			return "";
		if (type.IsInherited(BaseGameTriggerEntity))
			return "trigger";
		if (type.IsInherited(ShapeEntity))
			return "shape";
		return "";
	}

	protected void WriteEntity(notnull WorldEditorAPI api, notnull IEntitySource source)
	{
		IEntity entity = api.SourceToEntity(source);
		if (!entity)
			return;

		string line = "{\\"name\\": " + Quote(source.GetName()) + ", \\"class\\": " + Quote(source.GetClassName());
		if (GetKind(source) == "point")
		{
			string prefab;
			BaseContainer ancestor = source.GetAncestor();
			if (ancestor)
				prefab = ancestor.GetResourceName();
			line += ", \\"kind\\": \\"point\\", \\"center\\": " + Pair(entity.GetOrigin()) + ", \\"prefab\\": " + Quote(prefab);
			m_File.WriteLine(Separator() + line + "}");
			m_iWritten++;
			return;
		}

		if (GetKind(source) == "trigger")
		{
			float radius;
			source.Get("SphereRadius", radius);
			line += ", \\"kind\\": \\"trigger\\", \\"center\\": " + Pair(entity.GetOrigin()) + ", \\"radius\\": " + radius.ToString(-1, 3);
			m_File.WriteLine(Separator() + line + "}");
			m_iWritten++;
			return;
		}

		ShapeEntity shape = ShapeEntity.Cast(entity);
		array<vector> points = {};
		bool isCurve = !PolylineShapeEntity.Cast(entity);
		if (isCurve)
			shape.GenerateTesselatedShape(points);
		else
			shape.GetPointsPositions(points);
		if (points.Count() < 2)
			return;

		line += ", \\"kind\\": \\"shape\\", \\"curve\\": " + isCurve.ToString() + ", \\"closed\\": " + shape.IsClosed().ToString() + ", \\"points\\": [";
		line = Separator() + line;
		foreach (int index, vector point : points)
		{
			if (index > 0)
				line += ", ";
			line += Pair(entity.CoordToParent(point));

			// A long string is slow to build, so the file gets it in pieces.
			if (index % 50 == 49)
			{
				m_File.WriteLine(line);
				line = "";
			}
		}

		m_File.WriteLine(line + "]}");
		m_iWritten++;
	}

	protected string Separator()
	{
		if (m_iWritten > 0)
			return ",";
		return "";
	}

	protected string Pair(vector position)
	{
		return "[" + position[0].ToString(-1, 3) + ", " + position[2].ToString(-1, 3) + "]";
	}

	protected string Quote(string text)
	{
		text.Replace("\\\\", "/");
		text.Replace("\\"", "'");
		return "\\"" + text + "\\"";
	}
}
#endif // WORKBENCH
`;
    }
}

if (typeof window !== 'undefined') {
    window.WorkbenchReaderTemplate = WorkbenchReaderTemplate;
}
