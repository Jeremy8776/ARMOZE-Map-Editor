# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Removed
- **Supplied maps**: ARMOZE no longer offers maps to download. The Map Library now holds the map images you save yourself. Maps already on your PC stay there.

## [1.8.0] - 2026-12-28

### Removed
- **Map extractor**: the extractor window, its `Ctrl+Shift+T` shortcut and its bundled tools are gone. You can still open your own image files and use the Map Library.

## [1.7.1] - 2026-12-28

### Fixed
- **Export window**: on a 1080p or smaller screen, the export and close buttons were off screen. The window now fits the screen, its content scrolls, and the buttons stay in reach. The same limit applies to every other window.

## [1.7.0] - 2026-12-27

### Added
- **Zones in game**: the EnfusionScript export now has `IsInside(position)`, `GetZoneAt(position)` and player enter and leave events. They use the shape you drew, not a circle around it. Lines have no area, so nothing is inside them.
- **Send to Mod**: choose your mod folder once, then write the scripts into it from the Export window. ARMOZE asks before replacing a file it did not write or that you changed. An optional check compiles the mod in Workbench and shows pass or fail.
- **Mission markers**: 12 marker types, such as spawn, objective, vehicle and headquarters, with NATO-style symbols for four sides. Press `M`. Choose a game prefab for a marker and the Workbench plugin places it in the world. The game script lists them with `GetMarkers()`.
- **Routes**: plain routes, patrol routes with arrows, and phase lines named at both ends. Press `T`. A patrol route with a waypoint prefab makes one waypoint for each point.
- **Several zones at once**: Shift-click, drag a box over empty map, or press `Ctrl+A`. Move, restyle, copy, hide or delete them together. A style change copies only what you changed, so each zone keeps its own colour.
- **Align and space**: line zones up on any edge or centre, or make equal gaps between three or more. Other zones line up with a locked one.
- **Edit points**: drag the dot in the middle of a side to add a point. Alt-click a point, or right-click it, to remove it.
- **Layer groups**: `Ctrl+G` groups the selected zones. Fold, rename, hide, lock or drag a whole group in the layer list. Images can join a group too.
- **Locks**: `Ctrl+L` locks a zone or image, so it cannot be moved, changed or deleted. Clicks go through it to what is below.
- **Enter** finishes a route or a pen shape.
- **Measure**: press `K` and click along a path for the distance and bearing of each leg and the total. Close the shape for its area. The Data panel also shows the area or length of the selected zone.
- **Range rings**: give a marker up to 10 rings at any spacing. Each ring shows its distance, on the map and in exported images.
- **Go to grid reference**: press `J` or click the coordinates at the top, then type a grid reference or X, Z. The top bar also shows the grid reference under the pointer.
- **Terrain**: import a height map exported from the World Editor (ASC or 16-bit PNG) and see contour lines, relief shading or slope steepness on the map and in Map + Overlay images. Press `H`. ARMOZE keeps the height map for the next time you open that map, and an ASC file can calibrate the map.
- **Line of sight**: press `I`, then click an observer and a target. The line shows what the ground hides, with a side view of it. The top bar shows the ground height under the pointer.
- **Mission templates**: press `N` for a ready-made Conflict, capture and hold, or shrinking play area layout. Set the size, number of points or teams, and direction, and see it on the map before you add it. It arrives as one layer group of normal zones and markers, with spawn and capture point prefabs chosen.
- **Briefing slides**: press `B` and add a slide for each phase, or one for each layer group. A slide has a title, notes, legend, scale bar, grid with map references and a north arrow. Save all slides as a PDF, or one as a PNG. The briefing is saved in the project.
- **Overlay on the in-game map**: press `O` to put your visible zones on the 2D map of your mod, at the calibrated position. There is no image to save or import. Press it again and the new overlay replaces the old one, even while Workbench is open. ARMOZE asks before it replaces an image it did not make. Several mods with an overlay can be loaded together.
- **Read Zones from Workbench**: triggers and shapes you moved, resized or added in the World Editor come back onto the map, as one undo step. Your own triggers and shapes stay linked, so sending zones again updates them in place. The terrain size in Workbench can calibrate the map.
- **Workbench plugin**: now available. Running it again updates its own entities and removes deleted zones instead of adding duplicates. Everything else in the world is left alone.

### Fixed
- **Official maps**: an installed map could be blank or damaged, because parts of the download were written in the wrong place. If one of your maps looks wrong, remove it and install it again.
- **Tabs**: clicking the open tab no longer reloads an old copy over your work, and closing a tab no longer writes its zones into another tab.
- **Undo**: one step per edit. The first zone, deletes, style, label, visibility, rename, paste and layer order can all be undone and redone.
- **Unsaved work**: closing a tab or the window, or restarting to update, asks first, and still asks if the update installer fails to start. Documentation opens in its own window. The unsaved marker clears only after the project file is written.
- **Recovery**: a project loaded before its map is kept when the map opens. Work from the last session returns to its own map, and ARMOZE asks before adding it to a different one.
- **Extractor**: the three bulk modes no longer wait for keyboard input. Search finds long paths, with either slash direction. Each texture converts to its own image.
- **Calibration**: saved per map (file name and image size). Older size-only values are suggested, not applied. A map of exactly 1 m per pixel now counts as calibrated, and the project file remembers it.
- **Large shapes**: freehand zones with many points no longer make the Workbench plugin too large to compile.
- **Image export**: follows the layer order shown in the editor. Borders, line widths and labels are now large enough to read on the whole map, or match your current view. Lines use their own border width.
- **Image size**: images keep the size of the map. Resizing to a power of two is now a choice, on by default for the overlay texture and off for Map + Overlay, and the window shows the final size.
- **Uncalibrated maps**: ARMOZE asks before it exports world coordinates from a map that is not calibrated, and notes the map scale in the exported script and JSON. A scale or origin typed in the Export window is now remembered for the map.
- **Right-click menu**: it now opens on the map, and Rename works.
- **Label rotation**: selecting a zone shows its own rotation. Before, an edit could give it the rotation of the last zone.
- **Dropdowns**: the dropdown watcher no longer reacts to its own changes, which froze the editor at start on current Chromium.
- **EnfusionScript export**: declares the matching component class and adds `GetZones()`. The file now compiles in Workbench: `ZoneDefinition` members use `m_` names (`m_sName`, `m_vCenter`, `m_aPoints`), several zones no longer redeclare one variable, and backslashes or line breaks in zone names are handled.

### Security
- Project files and autosaved data are checked before use: ids, colours, geometry and embedded images.
- Icon, TIFF and font files ship with the app instead of loading from the internet, under a content security policy.
- The app opens only existing local folders, runs only its bundled extractor tools, and blocks navigation away from its own pages.

### Changed
- **Electron**: moved from the unsupported Electron 28 to Electron 45, which gets security fixes until 27 April 2027.
- **Build contents**: working notes, editor settings and log files are excluded from the packaged app.

### Removed
- The extractor's Tools Directory setting.

## [1.6.38] - 2026-09-22

### Added
- **Grid Settings**: a window for grid spacing, colours and snapping. The grid can be shown without snapping, and shows at every zoom level.
- **Official calibration**: maps from the catalogue arrive calibrated. Your own calibration is never overwritten.
- **Belleau Wood** in the map library.
- **Feedback**: opens a prefilled GitHub issue in your browser for you to check and send.

### Changed
- **Controls**: dropdowns, colour pickers, tooltips and window buttons now match the ARMOZE design.
- **Workbench plugin export**: marked as Coming Soon until tested in Workbench.

## [1.6.37] - 2026-09-22

### Fixed
- **Release pipeline**: test discovery no longer depends on shell glob expansion. `npm test` now runs `tests/run.js`, which enumerates `tests/*.test.js` in Node and fails on an empty suite. PowerShell on the Windows runner never expanded the glob, so the 1.6.36 release build failed before packaging and the installer was never published.
- **Dependency advisories**: updated `electron-updater` to 6.8.9 and `js-yaml` to 4.3.2, clearing the cross-origin credential leak in the updater's HTTP path. Production dependencies now report no known vulnerabilities.

### Changed
- **Build contents**: agent and editor metadata (`.claude/`, `.claude-memory/`, `CLAUDE.md`, `AGENT_GUIDE.md`) are excluded from the packaged app.
- **CI**: release workflow moved to Node 22 and `checkout@v5` / `setup-node@v5`.

## [1.6.36] - 2026-09-21

Built but never published; its contents ship in 1.6.37.

### Added
- **Structured logging**: `app-logger.js` writes to `userData/logs` with secret redaction, 5 MB rotation, renderer error forwarding, and extractor run diagnostics including hex exit codes and captured stderr.
- **Extractor Terms of Use gate**: versioned acknowledgement modal covering as-is use, absence of warranty and provider indemnity, user responsibility, and liability limits.
- **Open Logs button** on the extractor error state.

### Fixed
- **Packaged extractor failure** (exit `4294770688`): bundled tools now resolve from `process.resourcesPath/tools` via `extractor-runtime.js` and ship as `extraResources` rather than inside `app.asar`.
- **Exact-path search never matching**: PakInspector ANSI colour codes are stripped before matching listings, on both PowerShell 5.1 and 7.
- **False success on empty extraction**: search and bulk extraction exit non-zero when nothing is found or produced, so the UI reports failure.

## [1.6.35] - 2026-09-21

### Added
- **Enfusion coordinates**: added Workbench-style X/Z ground-plane coordinates throughout the editor.
- **Map calibration and grid controls**: terrain dimensions now establish metres-per-pixel scaling, with persistent grid settings and labelled 100 m / 1 km grid lines.
- **Exact coordinate editing**: selected zones can be positioned using world coordinates from the layer data panel.

### Changed
- **Coordinate-aware export and projects**: exports apply the saved coordinate system, and map calibration is restored with project and tab state.

## [1.6.34] - 2026-05-15

### Fixed
- **Lucide icon hydration**: routed icon rendering through a guarded helper so dynamic UI no longer passes DOM node lists as Lucide icon registries.
- **Release version progression**: moved the current app state past the installed `1.6.33` build so desktop auto-update can detect the next release.

## [1.6.33] - 2026-05-15

### Added
- **Layer stack interactions**: layers now behave more like a Photoshop stack, including drag reordering across zones and image overlays.
- **Map library persistence**: uploaded and converted maps can be saved for future use, appended to the map library, and permanently deleted when user-saved.

### Fixed
- **Inspector layout**: side-pinned inspectors release layout space when hidden, restore to a compact floating size, and no longer support bottom snapping.
- **Tab controls**: close and new-tab buttons render independently of Lucide hydration and dirty tabs show an unsaved marker.
- **App metadata**: synchronized displayed app versions and corrected the app version link to the active GitHub repository.

## [1.6.1] - 2026-04-27

### Fixed
- **Auto-Updater Diagnosability**: Wired `autoUpdater.logger = console` so update events are logged to `%APPDATA%/ARMOZE/logs/main.log` and the renderer console. Makes it possible to diagnose why electron-updater might fall back to the manual GitHub-API path on a given build.
- **Update Banner Copy**: The update banner now states explicitly whether it's offering a one-click in-app install or just opening the GitHub release page, so it's obvious which code path fired.

## [1.6.33] - 2026-05-15

### Added
- **Layer Order Service**: New `LayerOrderService` normalizes and persists a single layer stack across zones and image overlays. Exposes ordering APIs (`getLayers`, `moveLayer`, `placeLayerOnTop`, etc.) used by the renderer, tool manager, zone list, and project/tab restore so layer order stays consistent between sessions.
- **Inspector Layout Service**: New `InspectorLayoutService` provides pinned/floating inspector layout logic — drag, resize, pin/unpin, insets, and persisted layout.
- **Inspector pin/float**: ZoneInspectorShell now supports floating and pinned modes with drag handle, resize, overlay-aware titles, and chip positioning. When pinned, the app reserves inset space so the canvas isn't covered.

### Changed
- **Zone list**: now renders layers with `data-layer-index`/`draggable` and uses layer order for hit-testing.
- **Select & transform tools**: `SelectTool` and `OverlayTransformController` now consult layer order to determine the top layer and pointer allowance.
- **Image overlays**: `ImageOverlayManager` retains layer order; the image-overlay renderer accepts an overlays override; renderer draw switched to `drawLayers`.

### Fixed
- Cursor/hover and disabled-button styles; properties overlay group toggles.

## [1.6.32] - 2026-04-27

### Added
- **Recurring update checks**: in addition to the startup check, the app now polls for updates every 30 minutes while running. If a new release is published, the toast appears without needing a restart.
- **`check-for-updates` IPC handler**: an explicit "check now" entry point is wired in main, ready for a UI button later.

### Fixed
- **Listener leak**: `startAutoUpdateCheck` previously re-registered `autoUpdater.on(...)` listeners every call. With the new recurring-check interval, that would have stacked up over time. Listeners are now wired exactly once.

## [1.6.31] - 2026-04-27

### Fixed
- **Map size badge contrast**: the "X MB" badge on uninstalled Map Library cards now uses a darker, more opaque background (`rgba(0, 0, 0, 0.78)`) so it's readable against bright thumbnails like UK and Anizay.

## [1.6.3] - 2026-04-27

### Added
- **Map Library Thumbnails**: Each catalog map now ships with a small bundled JPEG preview (~30 KB each, ~330 KB total). The Map Library shows real previews for every map — installed or not — instead of a generic placeholder icon.

### Changed
- **Documentation**: README, `docs/wiki/Home.md`, and `docs/wiki/Getting-Started.md` updated to describe the on-demand Map Library, in-app auto-updates, and TIFF export. Catalog architecture briefly explained for users curious where their downloads land.
- **Pending-card hover**: uninstalled maps now de-saturate slightly (instead of the previous heavy grey-out) and pop to full colour on hover, since the card has a real preview to show.

## [1.6.2] - 2026-04-27

### Added
- **Map Library (Catalog System)**: Maps are no longer bundled inside the installer. The new `Maps/catalog.json` lists all official maps and the side-drawer renders each as a card with `Available` / `Downloading` / `Installed` states. Click any uninstalled map (or its install icon) to download it on demand from a permanent `maps-library-v1` GitHub release. Installed maps live in `%APPDATA%/ARMOZE/Maps/` so they survive app updates.
- **Per-card download progress**: a live progress bar + percentage badge during install.
- **Remove from PC**: trash icon on installed cards reclaims disk; re-installable any time.
- **GitHub Actions Release Pipeline** (`.github/workflows/release.yml`): pushing a `v*` tag (or manual dispatch) builds the Windows NSIS installer and publishes it + `latest.yml` to GitHub Releases via electron-builder, using the workflow's built-in `GITHUB_TOKEN`. No more local `npm run release`.
- **Auto-Updater Diagnosability**: `autoUpdater.logger = console` so update events land in `%APPDATA%/ARMOZE/logs/main.log` and the renderer console. The update banner copy now states explicitly whether the click does a one-click in-app install or just opens the GitHub release page.

### Changed
- **Installer Size**: Dropping all bundled map PNGs cuts the unpacked install from ~349 MB → ~165 MB. The 87 MB Zimnitrita map (and every other official map) is downloaded only when the user opts in.
- **Imported Maps Path**: Map Extractor / file-picker imports now write to `%APPDATA%/ARMOZE/Maps/` instead of the install directory. They show up in the side-drawer as catalog "Extras" and aren't wiped by app updates.
- **Map Side-Drawer**: rebuilt around the catalog. Backwards-compatible with user-imported maps that aren't in the catalog (still listed as extras).

### Removed
- **`Maps/maps.js`** manifest — replaced by `Maps/catalog.json` (a structured manifest with download URLs and sizes).
- **Bundled map PNGs** — moved to the `maps-library-v1` release as downloadable assets.

## [1.6.0] - 2026-04-26

### Added
- **In-App Auto-Updates**: Packaged builds now download and install updates in one click via `electron-updater`. The toast banner walks through Available → Downloading (with progress bar) → Restart & Install. Older releases without electron-updater metadata gracefully fall back to opening the GitHub release page.
- **TIFF Image Export**: New "Image Format" selector in the Export modal — both *Image Overlay* and *Map + Overlay* outputs can now be saved as TIFF in addition to PNG.
- **electron-builder Pipeline**: Added `npm run pack` / `dist` / `release` scripts and a `build` config (NSIS target, GitHub publish provider) so installers and `latest.yml` artifacts are produced and published in one command.

### Fixed
- **Map Extractor IDs**: Re-aligned the extractor handler with the actual DOM IDs in `map-extractor-view.js` (`extractorSearchTerm`, `extractorFilterExtension`, `searchTermGroup`, `filterExtensionGroup`, `extractorStatus`, `extractorResultMessage`) — the extractor was previously broken due to stale ID references. Also wired the missing `btnCancelExtractor` listener.
- **PowerShell Extraction Tools**: Fixed invalid `(Read-Host) -or (default)` pattern in `ExtractTexture.ps1` (the `-or` operator is boolean, not coalesce) and replaced unsupported `return if (...) {} else {}` syntax in `LibExtract.psm1` (parse error in Windows PowerShell 5.1).
- **PAK Filtered Extraction**: `Expand-PakFile` now tries multiple path-separator variants of filtered extraction before giving up, instead of falling back to a slow full-PAK extract.
- **Dead TIFF Code**: The previous `exportTIFF` referenced `UTIF` but the library was never loaded; UTIF is now loaded in `index.html`.

### Changed
- **Launcher Robustness**: `Launch ARMOZE.bat` now checks `.electron-runner` first before falling through to `node_modules/.bin/electron.cmd`, with a clearer error message pointing users at `npm install`.

## [1.5.0] - 2026-02-05

### Added
- **Map Extractor Improvements**:
    - **Open Output Folder**: Added a button to instantly open the destination folder after a successful extraction.
    - **Native Clipboard**: Implemented robust "Copy to Clipboard" functionality for extraction commands using Electron's native API.
    - **Smart Defaults**: Extractor now automatically defaults to the user's `Downloads` folder if no output directory is set.

### Fixed
- **Extraction Detection**: Fixed regex patterns to correctly identify successful extractions from the PowerShell script output.
- **Path Handling**: Improved handling of file paths with spaces in the "Open Folder" feature.

## [1.4.0] - 2026-01-23

### Added
- **Zone Fill Patterns**: Added support for custom fill patterns for zones (Solid, Diagonal, Vertical, Horizontal, Grid, Dots, Crosshatch).
- **Documentation Wiki**: Added comprehensive wiki documentation (Home, Getting Started, Drawing Tools, Project Management, Exporting).
- **Map Asset**: Added separate `Ruha_map.png` for cleaner map handling.

### Fixed
- **Git Ignoring**: Correctly ignored `Maps/temp_extract/` directory to prevent repository bloat.

## [1.3.2] - 2026-01-23

### Added
- **SEO Optimization**: Comprehensive search engine optimization including Open Graph tags, Twitter Cards, and JSON-LD structured data
- **Documentation**: Completely overhauled README.md with better structure, badges, and keyword optimization

## [1.3.1] - 2026-01-23

### Fixed
- **Deprecated API**: Replaced deprecated `substr()` with `substring()` for future browser compatibility
- **Null Safety**: Added defensive null-coalescing operators in zone coordinate formatting to prevent potential runtime errors
- **Code Cleanup**: Removed unused `dashMove` variable in ZoneRenderer
- **Code Cleanup**: Removed duplicate JSDoc comment block in ExportHandler
- **CSS Variable Typo**: Fixed `--text-muted` to `--color-text-muted` in calibration section
- **Comment Clarity**: Clarified confusing comment about `invertY` default value

## [1.3.0] - 2026-01-23

### Added
- **Modular Architecture**: Major refactoring to improve code maintainability and testability:
    - **UI Modules**: `TabManager`, `ZoneListUI`, `ZonePropertiesUI` for cleaner separation of concerns
    - **Service Modules**: `HistoryManager`, `ProjectManager`, `CalibrationService`, `FileHandler`
    - **Constants Module**: Centralized configuration values to eliminate magic numbers
- **Utils.offsetZone()**: New utility function for zone offset operations

### Fixed
- **Critical: Keyboard delete now saves history** - Deleting zones via Delete/Backspace key now properly saves to undo history
- **DDS Parser Logic**: Fixed incorrect rejection of valid uncompressed DDS files
- **Context Menu Integration**: Updated to use new modular methods

### Changed
- **app.js refactored**: Reduced from 1205 lines to ~420 lines by extracting modules
- All modules now have consistent `window.` exports for better interoperability
- Removed unused `render()` method from `ZoneRenderer` class
- Improved JSDoc documentation across all modules

## [1.2.0] - 2026-01-21

### Added
- **Right-Click Context Menu**: Right-click on zones (in list or canvas) for quick actions:
    - Rename, Duplicate, Copy, Paste, Delete, Toggle Visibility
- **Multi-Select Support**: Hold Shift and click to select multiple zone items in the layer list
- **Copy/Paste Zones**: Use Ctrl+C to copy and Ctrl+V to paste zones
- **Duplicate Shortcut**: Use Ctrl+D to quickly duplicate selected zone
- **Advanced Map Markers**: Added 20+ military and tactical marker types:
    - **Military**: Infantry, Motorized, Armor, Recon, Artillery, Mortar, Machine Gun, Anti-Tank, Anti-Air, Sniper, Medical, Supply, Maintenance, Headquarters
    - **Tactical**: Flag, Warning, Waypoint, Rally Point, Attack, Defend
- **Grid Snap Keyboard Shortcut**: Press `S` to toggle grid snapping (was documented but missing)
- **Label Styling Controls**: Full customization of zone label appearance:
    - Show/Hide label toggle
    - Custom label text color
    - Backdrop color with adjustable opacity
    - Label size (Small, Medium, Large)
    - Text shadow toggle for better readability

### Fixed
- **Critical: Rectangle zones now render correctly** (was missing rendering case)
- **Critical: Keyboard shortcuts no longer trigger while typing in input fields**
    - Backspace no longer deletes zones when editing zone name
    - Letter keys (V, R, C, L, P, D) no longer switch tools while typing
- **Critical: Image/TIFF export no longer crashes** (fixed missing renderer reference)
- **Critical: Calibration point picker now works correctly** (fixed property name mismatch)
- **Undo/Redo now captures zone drag and resize operations**
- Rectangle zones now fully supported: click detection, selection handles, resizing, dragging
- Rectangle coordinates now show in properties panel (Position and Size)
- Removed leftover development comments from code
- Added standard `appearance` CSS property for cross-browser compatibility

## [1.1.0] - 2026-01-21

### Added
- **Coordinate System Support**: Added "Invert Y Axis" option to support tactical coordinate systems (North = +Z) seamlessly.
- **Improved Calibration**: Updated the calibration tool to automatically calculate scale and origin with the new axis inversion logic.

### Fixed
- Addressed coordinate mismatch between Canvas (Y down) and Game World (Z up).

## [1.0.0] - 2026-01-21

### Added
- **Visual Zone Editor**:
    - Draw zones on custom map overlays using geometric shapes (Circle, Rectangle) or the Pen tool for complex polygons.
    - Support for multiple zone types: Safe, Restricted, PvP, Spawn, Objective, and Custom.
    - Visual styling options for zones (colors, dashed/dotted borders).
    - Grid snapping (`S` hotkey) and coordinate tracking.
    - Freehand drawing tool.
- **Export Capabilities**:
    - **Workbench Plugin**: Export directly to a `.c` script that acts as a generic Workbench Plugin, automating the creation of Trigger Entities in the World Editor.
    - **Game Mode Component**: Export to `SCR_ZoneManagerComponent.c` for direct code integration into game modes.
    - **Map Overlay**: Export the map canvas as a high-quality `.tiff` image.
    - **JSON Project**: Save and load project state to `.json` files.
- **Tools & UI**:
    - Undo/Redo functionality.
    - Loop closing with visual feedback for the Pen tool.
    - Interactive map navigation (Pan, Zoom, Fit View).
    - Dark mode, tactical aesthetic UI.
- **Documentation**:
    - Comprehensive `docs.html` guide included in the application.
    - Branded `README.md` with usage instructions.

### Changed
- Rebranded application to **ARMOZE** (Advanced Map Overlay Zone Editor).
- Updated logo to a vector-based tactical hex design.
