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

### Freehand (`D`)
- Click and drag to sketch organic shapes
- Release to finish the stroke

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
