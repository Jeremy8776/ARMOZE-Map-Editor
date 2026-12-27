# Drawing Tools

## Available tools

### Select (`V`)
- Select an existing zone
- Drag a zone to move it
- Resize using handles
- Drag floating labels when the label mode allows free placement
- Drag over empty map to select every zone that is completely inside the box
- Shift-click or Ctrl-click to add a zone to the selection, or take it out

### Rectangle (`R`)
- Click and drag to create rectangular areas
- Best for compounds, checkpoints, and simple objective spaces

### Circle (`C`)
- Click and drag from center to radius
- Best for safe zones, artillery radii, and spawn bubbles

### Line (`L`)
- Click and drag to create linear overlays or lane markers

### Pen (`P`)
- Click to place points
- Keep clicking to build the polygon/path
- Double-click or press Enter to finish

### Marker (`M`)
- Click to place a mission marker
- In the Zone Inspector, choose the type, the side and, if you want one, a game prefab
- Symbols stay the same size on screen when you zoom

### Route (`T`)
- Click to place each point, then double-click or press Enter to finish
- **Route** is a plain line, **Patrol** has arrows, **Phase Line** has its name at both ends

### Measure (`K`)
- Click each point. Every leg shows its distance and its bearing from north, in degrees and mils
- Click the first point again to close the shape and see its area
- Press Enter or double-click to stop, Escape to clear. The next click starts a new measurement
- Measurements are not saved or exported. On a map that is not calibrated they are in pixels

### Freehand (`D`)
- Click and drag to sketch organic shapes
- Release to finish the stroke

## Range rings

- Select a marker and fill in **Range Rings** in the inspector: the metres between rings, and how many
- The rings are saved with the marker and are drawn in exported images. They follow the map scale

## Go to a place

- Press `J`, or click the coordinates at the top of the window
- Type a grid reference such as `048 062`, written as on the in-game map. Three digits twice is a 100 m square, four a 10 m square
- Or type X and Z in metres with a comma: `4850, 6210`
- The map must be calibrated

## Mission templates (`N`)

| Template | What you get |
| --- | --- |
| Conflict | Two main bases with protected spawns, and capture points in a zigzag between them |
| Capture and Hold | One area to hold, and two or three teams at the same distance from it |
| Shrinking Play Area | Circles that get smaller, each inside the last. The centre can move at random |

- The layout goes in the middle of your current view, moved so it fits on the map. The window shows it before you add it
- Sizes start from the size of the map. On a map that is not calibrated they are in pixels
- Everything is a normal zone or marker in one layer group. All of it is selected, so you can drag it into place at once. One undo removes it
- Spawns and capture points have a game prefab, so the Workbench plugin places them. The rules of the game mode are not included: ARMOZE places the areas and entities, and your mod decides what they do

## Terrain

1. In the World Editor, open the Terrain Tool and choose **Export height map**. ASC is best, because it holds real heights. A 16-bit PNG also works, but ARMOZE then asks for the lowest and highest point
2. In ARMOZE, open the map and press `H`. Choose **Import Height Map**, or drop the `.asc` file on the map
3. Choose what to show: contour lines, relief shading, or slope steepness from 15°

- An ASC file is placed by its world coordinates when the map is calibrated. Otherwise the height map is stretched over the whole image
- If the map is not calibrated and has the same proportions as the ASC file, ARMOZE offers to use its size
- Shading and line of sight need a calibrated map
- Terrain is drawn in **Map + Overlay** images, not in the transparent overlay
- The height map is kept on this computer for each map. It is not in the project file, so somebody who opens your project imports it again. Grids over 4096 samples a side are thinned out

### Line of sight (`I`)

- Click the observer, then the target. Green ground can be seen and red ground is hidden
- The side view shows the ground between them. Set both heights above ground in the Terrain window
- Only the ground counts. Trees and buildings are not in a height map

## Snapping

- Turn snap on in the grid settings (`S`)
- Snap applies while drawing and while editing selected geometry
- The renderer provides visual snap feedback for edge alignment

## Working with several zones

- `Ctrl+A` selects all visible zones that are not locked. In the layer list, Shift-click selects a range
- Drag one selected zone to move them all
- The inspector aligns and spaces the selection. A style change goes to every selected zone, but only the setting you changed
- Copy, paste, duplicate, hide and delete work on the whole selection

## Points

- Select a polygon or route. Drag a hollow dot in the middle of a side to add a point
- Alt-click a point, or right-click it and choose **Remove Point**. A polygon keeps at least three points

## Groups and locks

- `Ctrl+G` groups the selected zones and `Ctrl+Shift+G` ungroups them
- Click a group in the layer list to select it. Its buttons rename, ungroup, lock and hide it
- Drag a layer onto a group to add it, or out of the group to remove it. Drag the group row to move it all
- `Ctrl+L` locks or unlocks. A locked layer cannot be moved, changed or deleted, and clicks on the map go through it. Select it in the layer list to unlock it
- **Read Zones from Workbench** still updates locked zones, after you agree to the changes

## Editing after creation

- The right layers panel lets you select, hide, expand, or delete zones
- The floating properties panel handles styling
- The bottom data footer shows live position and size data for the selected zone
