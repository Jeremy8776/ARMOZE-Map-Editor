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
 *   image its resource ID. So is MOD_ID, the GUID of the mod.
 * - Every name added to the map class ends with MOD_ID. Two mods that add the
 *   same name do not compile together.
 */
class OverlayScriptTemplate {
    /** @param {{west: number, south: number, east: number, north: number}} bounds world metres */
    static build(bounds) {
        const sides = ['west', 'south', 'east', 'north'].map(side => {
            if (!Number.isFinite(bounds[side])) throw new Error('The map has no world position.');
            return `\tprotected static const float ARMOZE_OVERLAY_${side.toUpperCase()}_${OverlayScriptTemplate.MOD_ID} = ${bounds[side].toFixed(3)};`;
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
OverlayScriptTemplate.MOD_ID = '__ARMOZE_MOD_ID__';

OverlayScriptTemplate.source = `// ARMOZE map overlay: shows the pushed image on the in-game map.
// To remove it, delete this file and the images with the same ID in UI/ARMOZE.
modded class SCR_MapEntity
{
	protected static const ResourceName ARMOZE_OVERLAY_IMAGE_${OverlayScriptTemplate.MOD_ID} = "{${OverlayScriptTemplate.IMAGE_ID}}UI/ARMOZE/ARMOZE_MapOverlay_${OverlayScriptTemplate.MOD_ID}.edds";

	// The world area the image covers, in metres.
/*BOUNDS*/

	// Above the map (-1000), below drawings (-500), markers and tools.
	protected static const int ARMOZE_OVERLAY_ORDER_${OverlayScriptTemplate.MOD_ID} = -900;

	protected ImageWidget m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID};

	//------------------------------------------------------------------------------------------------
	override protected void OnMapOpen(MapConfiguration config)
	{
		super.OnMapOpen(config);
		ArmozeRemoveOverlay_${OverlayScriptTemplate.MOD_ID}();

		m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID} = ImageWidget.Cast(GetGame().GetWorkspace().CreateWidget(
			WidgetType.ImageWidgetTypeID,
			WidgetFlags.VISIBLE | WidgetFlags.STRETCH | WidgetFlags.BLEND | WidgetFlags.IGNORE_CURSOR | WidgetFlags.NOFOCUS,
			Color.White, ARMOZE_OVERLAY_ORDER_${OverlayScriptTemplate.MOD_ID}, m_MapWidget.GetParent()));
		if (!m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID})
			return;

		if (!m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID}.LoadImageTexture(0, ARMOZE_OVERLAY_IMAGE_${OverlayScriptTemplate.MOD_ID}, true))
		{
			Print("ARMOZE: the map overlay image did not load. Push it again from ARMOZE.", LogLevel.WARNING);
			ArmozeRemoveOverlay_${OverlayScriptTemplate.MOD_ID}();
			return;
		}
		m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID}.SetImage(0);
		ArmozePlaceOverlay_${OverlayScriptTemplate.MOD_ID}();
	}

	//------------------------------------------------------------------------------------------------
	override protected void UpdateMap(float timeSlice)
	{
		super.UpdateMap(timeSlice);
		ArmozePlaceOverlay_${OverlayScriptTemplate.MOD_ID}();
	}

	//------------------------------------------------------------------------------------------------
	override protected void OnMapClose()
	{
		ArmozeRemoveOverlay_${OverlayScriptTemplate.MOD_ID}();
		super.OnMapClose();
	}

	//------------------------------------------------------------------------------------------------
	protected void ArmozePlaceOverlay_${OverlayScriptTemplate.MOD_ID}()
	{
		if (!m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID})
			return;

		int left, top, right, bottom;
		WorldToScreen(ARMOZE_OVERLAY_WEST_${OverlayScriptTemplate.MOD_ID}, ARMOZE_OVERLAY_NORTH_${OverlayScriptTemplate.MOD_ID}, left, top, true);
		WorldToScreen(ARMOZE_OVERLAY_EAST_${OverlayScriptTemplate.MOD_ID}, ARMOZE_OVERLAY_SOUTH_${OverlayScriptTemplate.MOD_ID}, right, bottom, true);

		WorkspaceWidget workspace = GetGame().GetWorkspace();
		FrameSlot.SetPos(m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID}, workspace.DPIUnscale(left), workspace.DPIUnscale(top));
		FrameSlot.SetSize(m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID}, workspace.DPIUnscale(right - left), workspace.DPIUnscale(bottom - top));
	}

	//------------------------------------------------------------------------------------------------
	protected void ArmozeRemoveOverlay_${OverlayScriptTemplate.MOD_ID}()
	{
		if (m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID})
			m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID}.RemoveFromHierarchy();
		m_wArmozeOverlay_${OverlayScriptTemplate.MOD_ID} = null;
	}
}
`;

window.OverlayScriptTemplate = OverlayScriptTemplate;
