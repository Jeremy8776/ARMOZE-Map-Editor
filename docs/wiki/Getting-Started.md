# Getting Started

## Launching the app

ARMOZE currently runs as an Electron desktop app:

```bash
npm install
npm start
```

## Loading a map

You can start from:

1. A dropped `.png`, `.jpg`, `.dds`, or `.edds` file
2. The file picker on the landing screen
3. The **Map Library** in the side-drawer, which shows the map images you saved. Click a card to open the map. Saved maps survive app updates.

### About the Map Library

ARMOZE does not supply maps. When you open your own image, you can save it to the library. Saved maps are kept under `%APPDATA%/ARMOZE/Maps/` (Windows), and the trash icon on a card removes one.

## Navigating the workspace

| Action | Control |
| --- | --- |
| Zoom | Mouse wheel |
| Pan | Pan tool or middle mouse drag |
| Fit View | `F` |
| Grid and snap settings | `S` |

The workspace is designed as a full-bleed map layer with toolbar, tabs, layers, and the floating properties panel overlaid on top.

## First useful workflow

1. Load a map
2. Draw a rectangle or circle
3. Select it
4. Adjust fill, border, and label styling from the floating panel
5. Save the project or export the result
