# Exporting

## Current export formats

| Format | Label in app | Use |
| --- | --- | --- |
| Script export | `EnfusionScript (.c)` | Game mode component with zone checks and player enter/leave events |
| Overlay image | `Image Overlay (.png)` | Transparent overlay output |
| JSON export | `JSON Config` | Portable exported configuration |
| Briefing slides | Briefing window (`B`) | PDF or PNG slides with legend, scale bar and grid |
| Workbench export | `Workbench Plugin (.c)` | Creates or updates trigger entities in the World Editor |

## Enfusion Workbench coordinates

The editor uses the same ground-plane convention as Enfusion Workbench:

- `X` increases to the right/east
- `Z` increases upward/north on the map
- `Y` is elevation and is exported as `0` for 2D zones
- World Origin (`X`, `Z`) is the bottom-left map coordinate
- Map Scale is measured in metres per pixel
- Map Calibration accepts the terrain's world size in metres; it is saved for each map (file name and image size) and restored automatically the next time the same map loads

The live cursor readout, selected-zone data, snapping grid, EnfusionScript export, JSON export, and Workbench export all use the same calibrated transform. The Reforger grid automatically shows and snaps to 1 km squares when zoomed out, then switches to 100 m squares when zoomed in; 1 km lines remain emphasized at the detailed level.

ARMOZE warns you before it exports coordinates from a map that is not calibrated, because it then treats 1 pixel as 1 metre. The scale used is written at the top of the script, and in the JSON file.

## Image settings

- **Border and Label Size**: *Readable on the whole map* sizes borders and labels for looking at the full map. *Same as my current view* copies how they look at your current zoom. *Exact image pixels* draws a 3 px border as 3 pixels of the image.
- **Resize to power of two**: useful for Workbench textures. A map that is not square is stretched, but the texture still lines up when it covers the same area as the map. It is off for Map + Overlay.

## Exact zone placement

Select a drawn circle, rectangle, line, or polygon and open **Exact Coordinates** in the Zone Inspector. Enter Workbench X/Z values in metres, then choose **Pin to Coordinates**. Circle radius and rectangle dimensions are also entered in metres, so a circle can be placed at `X 1191.721`, `Z 1448.443` with a `1000 m` radius without estimating against the image.

The Workbench Transformation panel shows coords as X, Y, Z where **Y is elevation** (height above ground). When copying a position from Workbench, take the **X** and **Z** values and ignore Y.

## Zones in your game mode

`EnfusionScript (.c)` exports `SCR_ZoneManagerComponent`. Put the file in your mod's `Scripts/Game` folder and add the component to your game mode entity.

| Call | Result |
| --- | --- |
| `zone.IsInside(position)` | True when the position is inside that zone |
| `zoneManager.IsInside(position)` | True when the position is inside any zone |
| `zoneManager.GetZoneAt(position)` | The zone at the position, or `null`. Where zones overlap, the one drawn on top wins |
| `zoneManager.GetZones()` | Every exported zone |
| `zoneManager.GetMarkers()` | Every mission marker. Give a type for only those, for example `GetMarkers("spawn")` |
| `zoneManager.GetOnPlayerEnterZone()` | Event: a player entered a zone |
| `zoneManager.GetOnPlayerLeaveZone()` | Event: a player left a zone, died, lost their character or disconnected |

```c
void Setup(SCR_ZoneManagerComponent zoneManager)
{
    zoneManager.GetOnPlayerEnterZone().Insert(OnEnterZone);
}

void OnEnterZone(int playerId, ZoneDefinition zone)
{
    Print("Player " + playerId + " entered " + zone.m_sName);
}
```

- Checks use the shape you drew, not a circle around it. Height is ignored.
- **Lines have no area.** Nothing is ever inside a line, so a line has no enter or leave events. Draw a thin rectangle if you need them. Lines are still in `GetZones()`.
- Events run on the server only. Positions are checked twice a second, so a player who crosses a small zone faster than that can be missed.
- Overlapping zones each send their own events.
- Keep your own code in another file. The next export replaces this one.

## Workbench plugin

`Workbench Plugin (.c)` goes in your mod's `Scripts/WorkbenchGame` folder. Open your world, then run **Plugins > ARMOZE: Import Zones**.

Each zone becomes a trigger entity. Triggers in the engine are spheres, so shapes other than circles get the smallest sphere around their bounds plus an outline of the true shape. Use the game mode component above when you need the exact shape.

Markers and routes:

- A marker with a prefab places that prefab in the world. A marker without one is for planning only and is skipped.
- A route becomes an outline, without a trigger. A patrol route with a waypoint prefab also gets one waypoint for each point. You still assign the waypoints to an AI group yourself.
- The prefab list has common game prefabs. For your own, copy the path from the Workbench Resource Browser. If the mod cannot find a prefab, the log says which one.
- If you change the prefab of a marker, the entity is replaced. One that you added child entities to keeps its old prefab, with a warning.

Run the plugin again after a new export:

- Zones you moved, resized or renamed are updated in place. Components, child entities and other settings you added stay.
- Zones you deleted in ARMOZE are removed from the world. One that has child entities is kept, with a warning in the log.
- Everything else in the world is left alone, including copies you made of a zone entity.

The plugin finds its entities by name, for example `Red_Base_ARMOZE_51a58144_a87d850b`. Keep the part from `_ARMOZE_` onwards. If you change it, the next import makes a new entity.

## Read zones from Workbench

Changes you make in the World Editor can come back to the map.

1. Send your zones to the mod once. With no zones yet, press **Read Zones from Workbench** in the toolbar and let ARMOZE send only the plugin.
2. Open your world in Workbench and run **Plugins > ARMOZE: Read Zones**.
3. In ARMOZE, press **Read Zones from Workbench**. It tells you what will change before it changes anything. One undo puts it all back.

What is read:

- With nothing selected in Workbench: every trigger, and the outlines ARMOZE made. Select your own polylines first if you want them too, because a terrain has many shapes that are not zones.
- For shapes other than circles, the outline counts. Moving only the sphere around it does nothing.
- Your own named triggers and polylines stay linked. The next import moves the original entity and never deletes it.
- Markers that ARMOZE placed are read too. Waypoints are not: for a patrol route, move the points of its outline.
- Entities without a name, and splines, come in as copies. ARMOZE does not write those back. Give the entity a name in Workbench to link it.
- A zone that is not in the world stays on your map.

If the map is not calibrated and has the same proportions as the terrain, ARMOZE offers to use the terrain size from Workbench.

## Send to Mod

1. In the Export window, choose your mod folder. This is the source folder that holds the `.gproj` file. ARMOZE remembers it.
2. Select **Send to Mod**. ARMOZE writes `Scripts/Game/SCR_ZoneManagerComponent.c`, and `ARMOZE_ImportZonesPlugin.c` and `ARMOZE_ReadZonesPlugin.c` in `Scripts/WorkbenchGame`.

ARMOZE asks before it replaces a file it did not write, or one you changed afterwards. If you already have an older copy of any of these scripts in another folder of the mod, delete it, because two copies of a class do not compile.

Tick **Check that the mod compiles in Workbench** to compile the whole mod after sending. This needs Arma Reforger Tools from Steam, takes a few seconds, and Workbench must be closed. The result is pass, fail with the first errors, or not checked with the reason. The check covers scripts only. It does not tell you about a missing dependency that no script uses. Workbench may add its normal `resourceDatabase.rdb` file to the mod folder.

## Put the overlay on the in-game map

This shows your zones on the 2D map that players open, in Workbench and in the game. You do not need to save or import an image.

1. Calibrate the map first. The overlay uses the calibration for its position and size
2. Show the layers you want to see. Hidden zones and images are left out
3. Press `O`, or select **Put Overlay on In-Game Map** in the Export window. The first time, choose your mod folder
4. In Workbench, start the game mode and open the map

To change it, edit your zones and press `O` again. Close and open the map to see the new overlay. You do not need to restart the game mode.

If Workbench was open when you first did this, or when you changed the calibration, stop the game mode and choose **Reload Scripts** in the Script Editor.

ARMOZE writes these files into the mod. `<ID>` is the GUID of your mod, from its `.gproj` file:

| File | Purpose |
| --- | --- |
| `UI/ARMOZE/ARMOZE_MapOverlay_<ID>.png` | The image |
| `UI/ARMOZE/ARMOZE_MapOverlay_<ID>.edds` and `.edds.meta` | The same image as a game texture, and its resource ID |
| `Scripts/Game/ARMOZE_MapOverlay_<ID>.c` | Shows the texture on the map at the right place |

Good to know:

- A mod has one overlay. It shows on the map of every world in that mod, at the same coordinates
- Two mods that each have an overlay can be loaded together. Both overlays show
- It shows on every 2D map in the game, for every player. It lies on top of the map and its built-in icons, and under player markers and drawings
- **Border and Label Size** in the Export window also applies to the overlay
- ARMOZE asks before it replaces an image or script that it did not write, or that you changed. It keeps your import settings
- To remove the overlay, delete the script and the `UI/ARMOZE` folder

## Briefing slides

Press `B` to open the Briefing window.

1. On the map, show only the layers for this phase and zoom to the area
2. Choose **Add Slide**. The slide remembers which layers are visible and which part of the map you see
3. Give it a title and notes. Repeat for each phase
4. Choose **Save All (PDF)**, or **Save Slide (PNG)** for one picture. Slides can be 16:9 or A4 landscape

- **Slide per Group** makes one slide for each layer group (`Ctrl+G`), which is quick when each phase is a group. Layers without a group are on every slide
- A slide does not copy your zones. Move a zone and it moves on every slide. New zones are not added to old slides: show them on the map, select the slide and choose **Update from Map**
- The legend lists only what is inside the picture. Markers of the same type, side and colour share one row
- The scale bar and grid need a calibrated map. Grid numbers are the same as on the in-game map
- Contours and shading show as you set them in the Terrain window
- Text in the PDF is part of the picture, so it cannot be searched or copied

## Typical export workflow

1. Finish zone placement and styling
2. Open Export
3. Choose the output format
4. Review coordinate settings
5. Generate and export
