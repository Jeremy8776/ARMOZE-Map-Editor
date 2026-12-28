<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/art/banner-still.webp">
    <img src="docs/art/banner.webp" alt="ARMOZE. Draw it on the map. Play it in your game. The O of the name is drawn as a zone, and then a route." width="100%">
  </picture>
</p>

ARMOZE is a map editor for people who make missions for tactical games. Draw zones, markers and routes on the map of a terrain, then send
them to your mod at the right coordinates, or brief your group with them.

<p align="center">
  <a href="https://github.com/Jeremy8776/ARMOZE-Map-Editor/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="docs/wiki/Getting-Started.md">Getting started</a>
  &nbsp;·&nbsp; <a href="CHANGELOG.md">What is new</a>
</p>

<p align="center">
  <img src="docs/art/editor.jpg" alt="The editor with an attack drawn on a map: two bases, a hatched objective, arrows, a phase line, unit symbols and range rings. The layers are listed on the right." width="100%">
</p>

<p align="center"><sub>The real editor, on the Belleau Wood map. The operation is made up.</sub></p>

## Your first zone

1. Run the [installer](https://github.com/Jeremy8776/ARMOZE-Map-Editor/releases/latest). It needs no admin rights.
2. Pick a terrain from the **Map Library**, or drop in your own `.png`, `.jpg` or `.dds`.
3. Press `R` and drag a rectangle. That is a zone.
4. Press `Ctrl + E` to export it.

> [!IMPORTANT]
> **Windows will say "unknown publisher"**, because the installer is not code-signed. Choose **More info**, then **Run anyway**.

> [!TIP]
> **Calibrate before you export.** ARMOZE needs the size of the terrain to turn pixels into metres. Belleau Wood arrives calibrated. For
> other maps, enter the size once and it is remembered. ARMOZE warns you if you forget.

## From the map to the game

| You want | Use | You get |
|---|---|---|
| Rules that react to players | **Send to Mod** | A game mode component with `IsInside`, `GetZoneAt`, and events when a player enters or leaves. It checks the shape you drew, not a circle around it |
| Entities in your game's world editor | **Editor plugin** | Triggers, outlines, placed prefabs and patrol waypoints. Run it again and it updates its own, with no duplicates |
| Your drawing on the in-game map | `O` | The overlay on the 2D map that players open. There is no image to import |
| Changes from the world editor, back here | **Read Zones** | What you moved, resized or added there, as one undo step |
| A picture or data | **Export** | A PNG or TIFF overlay, with or without the map, or JSON |

A few lines in your mod are enough to react to a zone:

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

[Exporting](docs/wiki/Exporting.md) has every call, file and limit.

## Start from a layout

Press `N`, choose a template and set its size. It arrives as normal zones and markers in one group, so you can drag it into place and
change anything. The rules of the game mode stay with your mod.

<table>
  <tr>
    <td width="33%"><img src="docs/art/template-conflict.jpg" alt="Two bases with five capture points in a zigzag between them."><br><b>Conflict</b><br>Two main bases, with capture points between them</td>
    <td width="33%"><img src="docs/art/template-hold.jpg" alt="One area in the middle with a team on each side."><br><b>Capture and Hold</b><br>One area, and two or three teams at the same distance</td>
    <td width="33%"><img src="docs/art/template-shrink.jpg" alt="Five circles, each inside the last."><br><b>Shrinking Play Area</b><br>Circles that close in, with a centre that can drift</td>
  </tr>
</table>

## Brief your group

Press `B`. Each slide remembers which layers it shows and which part of the map, so one plan becomes a slide for each phase. The
legend, scale bar and grid are made for you. Save the slides as a PDF or PNG.

<p align="center">
  <img src="docs/art/briefing.jpg" alt="A briefing slide called Phase 2, take the wood, with the map, notes, a legend, a scale bar and a north arrow." width="100%">
</p>

## On the drawing table

- **Shapes and symbols.** Rectangles, circles, polygons, freehand and lines, 12 kinds of marker with NATO-style symbols, patrol routes and phase lines.
- **Ground.** Import a height map for contours, shading and slope. Press `I` to see what the ground hides between two points.
- **Distance.** Measure legs, bearings and areas, put range rings on a marker, or press `J` to jump to a grid reference.
- **Order.** Groups, locks, alignment, snapping, saved styles and several maps in tabs.

[Drawing tools](docs/wiki/Drawing-Tools.md) explains each one.

## What it does to your files

- **Your mod.** ARMOZE writes only to the mod folder you choose, and asks before it replaces a file it did not write or that you changed.
- **Your world.** The editor plugin changes only its own entities and the ones you linked. A deleted zone that has child entities is kept, with a warning.
- **Your maps.** Downloaded maps stay in your Windows profile, so they survive updates.
- **The internet.** ARMOZE checks GitHub for new versions and gets the maps you pick from there. You choose when to install an update.

## Keyboard

The ones worth learning first are `V` select, `R` rectangle, `P` polygon, `M` marker, `T` route and `F` fit the map.

<details>
<summary><b>All shortcuts</b></summary>

| Draw | | Plan | | Edit | |
|---|---|---|---|---|---|
| `V` | Select | `N` | Mission templates | `Ctrl + Z` | Undo |
| `R` | Rectangle | `B` | Briefing slides | `Ctrl + Y` | Redo |
| `C` | Circle | `H` | Terrain | `Ctrl + A` | Select all |
| `L` | Line | `I` | Line of sight | `Ctrl + C`, `Ctrl + V` | Copy, paste |
| `P` | Pen, for polygons | `K` | Measure | `Ctrl + D` | Duplicate |
| `D` | Freehand | `J` | Go to grid reference | `Ctrl + G` | Group |
| `M` | Marker | `O` | Overlay on the in-game map | `Ctrl + Shift + G` | Ungroup |
| `T` | Route | `Ctrl + E` | Export | `Ctrl + L` | Lock, unlock |
| `S` | Grid and snapping | `Ctrl + Shift + T` | Map extractor | `Delete` | Delete |
| `F` | Fit the map | `?` | Documentation | `Enter` | Finish a route or polygon |

</details>

<details>
<summary><b>Run it from source</b></summary>

You need [Node.js](https://nodejs.org) and git.

```powershell
git clone https://github.com/Jeremy8776/ARMOZE-Map-Editor
cd ARMOZE-Map-Editor
npm install
npm start
```

Run the tests with `npm test`. The editor is plain JavaScript on a canvas, in Electron, with no framework and no build step. It begins in
[js/app.js](js/app.js).

The pictures on this page are drawn by the editor. To make them again, install Belleau Wood from the Map Library, then run
`npx electron docs/art/pictures.js`.

</details>

## Help and licence

The `?` key opens the manual inside the app, and [the wiki pages](docs/wiki/Home.md) cover the same ground. Found a bug or miss something?
[Open an issue](https://github.com/Jeremy8776/ARMOZE-Map-Editor/issues).

The map extractor uses [PakInspector](https://github.com/rvost/PakInspector) 1.1.0 by rvost, unmodified, under the [Apache 2.0 licence](tools/PakInspector.LICENSE.txt).

MIT licence. ARMOZE is a community tool and is not affiliated with or endorsed by any game publisher.
