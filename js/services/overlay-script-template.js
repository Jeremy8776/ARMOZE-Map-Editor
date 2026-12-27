/**
 * Overlay Script Template
 *
 * The game script that shows the overlay image on the in-game 2D map, at the
 * world position of the map it was drawn on. It adds to the map itself, so it
 * works with every map config and needs no change to them.
 *
 * Invariants:
 * - The image is read past the texture cache, so an image that was pushed again
 *   appears the next time the map opens, also in a session that is running.
 * - IMAGE_ID is filled in by the main process (mod-overlay.js), which gives the
 *   image its resource ID.
 */
class OverlayScriptTemplate {
    /** @param {{west: number, south: number, east: number, north: number}} bounds world metres */
    static build(bounds) {
        const sides = ['west', 'south', 'east', 'north'].map(side => {
            if (!Number.isFinite(bounds[side])) throw new Error('The map has no world position.');
            return `\tprotected static const float ARMOZE_OVERLAY_${side.toUpperCase()} = ${bounds[side].toFixed(3)};`;
        });
        return OverlayScriptTemplate.source.replace('/*BOUNDS*/', () => sides.join('\n'));
    }

    /** World rectangle covered by the whole map image. */
    static boundsOf(coordinateSystem, mapWidth, mapHeight) {
        const topLeft = coordinateSystem.mapToWorld({ x: 0, y: 0 });
        const bottomRight = coordinateSystem.mapToWorld({ x: mapWidth, y: mapHeight });
        return { west: topLeft.x, south: bottomRight.z, east: bottomRight.x, north: topLeft.z };
    }
}

OverlayScriptTemplate.IMAGE_ID = '__ARMOZE_IMAGE_ID__';

OverlayScriptTemplate.source = `// ARMOZE map overlay: shows the pushed image on the in-game map.
// To remove it, delete this file and the UI/ARMOZE folder.
modded class SCR_MapEntity
{
	protected static const ResourceName ARMOZE_OVERLAY_IMAGE = "{${OverlayScriptTemplate.IMAGE_ID}}UI/ARMOZE/ARMOZE_MapOverlay.edds";

	// The world area the image covers, in metres.
/*BOUNDS*/

	// Above the map (-1000), below drawings (-500), markers and tools.
	protected static const int ARMOZE_OVERLAY_ORDER = -900;

	protected ImageWidget m_wArmozeOverlay;

	//------------------------------------------------------------------------------------------------
	override protected void OnMapOpen(MapConfiguration config)
	{
		super.OnMapOpen(config);
		ArmozeRemoveOverlay();

		m_wArmozeOverlay = ImageWidget.Cast(GetGame().GetWorkspace().CreateWidget(
			WidgetType.ImageWidgetTypeID,
			WidgetFlags.VISIBLE | WidgetFlags.STRETCH | WidgetFlags.BLEND | WidgetFlags.IGNORE_CURSOR | WidgetFlags.NOFOCUS,
			Color.White, ARMOZE_OVERLAY_ORDER, m_MapWidget.GetParent()));
		if (!m_wArmozeOverlay)
			return;

		if (!m_wArmozeOverlay.LoadImageTexture(0, ARMOZE_OVERLAY_IMAGE, true))
		{
			Print("ARMOZE: the map overlay image did not load. Push it again from ARMOZE.", LogLevel.WARNING);
			ArmozeRemoveOverlay();
			return;
		}
		m_wArmozeOverlay.SetImage(0);
		ArmozePlaceOverlay();
	}

	//------------------------------------------------------------------------------------------------
	override protected void UpdateMap(float timeSlice)
	{
		super.UpdateMap(timeSlice);
		ArmozePlaceOverlay();
	}

	//------------------------------------------------------------------------------------------------
	override protected void OnMapClose()
	{
		ArmozeRemoveOverlay();
		super.OnMapClose();
	}

	//------------------------------------------------------------------------------------------------
	protected void ArmozePlaceOverlay()
	{
		if (!m_wArmozeOverlay)
			return;

		int left, top, right, bottom;
		WorldToScreen(ARMOZE_OVERLAY_WEST, ARMOZE_OVERLAY_NORTH, left, top, true);
		WorldToScreen(ARMOZE_OVERLAY_EAST, ARMOZE_OVERLAY_SOUTH, right, bottom, true);

		WorkspaceWidget workspace = GetGame().GetWorkspace();
		FrameSlot.SetPos(m_wArmozeOverlay, workspace.DPIUnscale(left), workspace.DPIUnscale(top));
		FrameSlot.SetSize(m_wArmozeOverlay, workspace.DPIUnscale(right - left), workspace.DPIUnscale(bottom - top));
	}

	//------------------------------------------------------------------------------------------------
	protected void ArmozeRemoveOverlay()
	{
		if (m_wArmozeOverlay)
			m_wArmozeOverlay.RemoveFromHierarchy();
		m_wArmozeOverlay = null;
	}
}
`;

window.OverlayScriptTemplate = OverlayScriptTemplate;
