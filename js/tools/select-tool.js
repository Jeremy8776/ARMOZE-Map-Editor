/**
 * Select Tool Module
 * Handles selection, dragging zones, and resizing via handles
 */
class SelectTool {
    constructor(canvasCore, zoneManager, imageOverlayManager = null, layerOrderService = null) {
        this.core = canvasCore;
        this.manager = zoneManager;
        this.imageOverlayManager = imageOverlayManager;
        this.layerOrderService = layerOrderService;

        this.isDragging = false;
        this.isDraggingHandle = false;
        this.isDraggingLabel = false;
        this.draggedHandleIndex = -1;
        this.dragStart = null;
        this.dragOffset = { x: 0, y: 0 };
        this.labelDragOffset = { x: 0, y: 0 };
        this.hasDragged = false; // Track if actual dragging occurred
        this.snapPreview = null;
        this.labelUtils = new ZoneLabelUtils(canvasCore);
        this.labelHitTester = new ZoneLabelHitTester(canvasCore, this.labelUtils);
        this.snapPreviewBuilder = new ZoneSnapPreviewBuilder();
        this.overlayTransforms = new OverlayTransformController(this);
        this.gestures = new SelectionGestures(this);
        this.pressedZoneId = null; // the zone under the pointer when a move starts

        // Callback for history save
        this.onDragComplete = null;

        this.handleSelectStartWhileDragging = (event) => {
            if (this.isDragging || this.isDraggingHandle || this.isDraggingLabel || this.overlayTransforms.hasActiveInteraction()) {
                event.preventDefault();
            }
        };
    }

    setDragInteractionLock(locked) {
        document.body.classList.toggle('is-zone-dragging', locked);
        document.removeEventListener('selectstart', this.handleSelectStartWhileDragging);
        if (locked) {
            document.addEventListener('selectstart', this.handleSelectStartWhileDragging);
        }
    }

    onDown(mapPos, event = null) {
        if (event?.shiftKey || event?.ctrlKey || event?.metaKey) {
            // Shift on a corner of the selected image is a free resize, not a selection.
            const { imageOverlayManager: images } = this;
            if (event.shiftKey && images?.selectedOverlayId && images.findHandleAtPoint(mapPos, this.core.zoom) !== -1
                && this.overlayTransforms.handlePointerDown(mapPos)) return;
            if (!this.gestures.toggleAt(mapPos)) this.gestures.startBox(mapPos, [...this.manager.selectedZoneIds]);
            return;
        }
        if (this.overlayTransforms.handlePointerDown(mapPos)) {
            return;
        }

        if (this.gestures.editableZone()) {
            const labelHit = this.findLabelAtPoint(mapPos);
            if (labelHit) {
                this.isDraggingLabel = true;
                this.dragStart = mapPos;
                this.labelDragOffset = {
                    x: mapPos.x - labelHit.centerX,
                    y: mapPos.y - labelHit.centerY
                };
                this.core.container.style.cursor = 'grabbing';
                this.setDragInteractionLock(true);
                return;
            }
        }

        const zoneFromLabel = this.findZoneLabelAtPoint(mapPos);
        if (zoneFromLabel) {
            if (!this.manager.isSelected(zoneFromLabel.id)) {
                this.manager.selectZone(zoneFromLabel.id);
                this.core.requestRender();
                return;
            }
        }

        if (event?.altKey) {
            const pointIndex = this.gestures.removablePointAt(mapPos);
            if (pointIndex !== -1) {
                this.gestures.removePoint(pointIndex);
                return;
            }
        }

        // First, check if clicking on a handle of the selected zone
        if (this.gestures.editableZone()) {
            let handleIndex = this.findHandleAtPoint(mapPos);
            if (handleIndex === -1) {
                this.gestures.newPoint = this.gestures.midpointAt(mapPos);
                handleIndex = this.gestures.newPoint?.index ?? -1;
            }
            if (handleIndex !== -1) {
                this.isDraggingHandle = true;
                this.draggedHandleIndex = handleIndex;
                this.dragStart = mapPos;
                this.setDragInteractionLock(true);
                return;
            }
        }

        // Check if clicking on a zone
        const topLayer = this.findTopLayerAtPoint(mapPos);
        const zone = topLayer?.kind === 'zone' ? topLayer.item : zoneFromLabel;
        if (zone) {
            this.imageOverlayManager?.selectOverlay(null, { render: false });
            // If clicking on already selected zone, start dragging
            if (this.manager.isSelected(zone.id)) {
                this.isDragging = true;
                this.pressedZoneId = zone.id;
                this.dragStart = mapPos;
                this.setDragInteractionLock(true);

                // Calculate offset from zone center/position
                const anchor = ZoneGeometry.anchor(zone);
                this.dragOffset = { x: mapPos.x - anchor.x, y: mapPos.y - anchor.y };
            } else {
                // Select the zone
                this.manager.selectZone(zone.id);
            }
        } else {
            this.manager.selectZone(null);
            this.imageOverlayManager?.selectOverlay(null, { render: false });
            this.gestures.startBox(mapPos);
        }
        this.core.requestRender();
    }

    onMove(mapPos, event = null) {
        if (this.gestures.box) {
            this.gestures.box.end = mapPos;
            this.core.requestRender();
        } else if (this.overlayTransforms.handlePointerMove(mapPos, event)) {
            this.core.requestRender();
        } else if (this.isDraggingLabel && this.manager.selectedZoneId) {
            this.dragLabel(mapPos);
            this.core.requestRender();
        } else if (this.isDraggingHandle && this.manager.selectedZoneId) {
            this.dragHandle(mapPos);
            this.core.requestRender();
        } else if (this.isDragging && this.manager.selectedZoneId) {
            this.dragZone(mapPos);
            this.core.requestRender();
        } else {
            // Handle hover and cursor updates
            const topLayer = this.findTopLayerAtPoint(mapPos);
            if (topLayer?.kind === 'overlay') {
                this.imageOverlayManager.setHoveredOverlay(topLayer.id);
                if (this.manager.hoveredZoneId) {
                    this.manager.setHoveredZone(null);
                }
            } else {
                this.imageOverlayManager?.setHoveredOverlay(null);
                const hoveredZone = topLayer?.kind === 'zone' ? topLayer.item : this.findZoneLabelAtPoint(mapPos);
                if (hoveredZone && hoveredZone.id !== this.manager.hoveredZoneId) {
                    this.manager.setHoveredZone(hoveredZone.id);
                } else if (!hoveredZone && this.manager.hoveredZoneId) {
                    this.manager.setHoveredZone(null);
                }
            }

            this.updateCursor(mapPos);
        }
    }

    onUp(mapPos) {
        if (this.gestures.box) {
            this.gestures.finishBox();
            this.core.requestRender();
        } else if (this.isDragging && !this.hasDragged && this.manager.selectedZoneIds.length > 1) {
            this.manager.selectZone(this.pressedZoneId); // a click on one of several picks that one
        }
        const overlayDragged = this.overlayTransforms.hasActiveInteraction() && this.overlayTransforms.hasDragged;
        const anyDragged = this.hasDragged || overlayDragged;
        if ((this.isDragging || this.isDraggingHandle || this.isDraggingLabel || overlayDragged) && anyDragged) {
            // Trigger update callback
            const zone = this.manager.getSelectedZone();
            if (zone && this.manager.onZoneUpdated) {
                this.manager.onZoneUpdated(zone);
            }
            this.manager.saveToStorage();
            this.imageOverlayManager?.saveToStorage();

            // Trigger history save callback
            if (this.onDragComplete) {
                this.onDragComplete();
            }
        }

        this.isDragging = false;
        this.isDraggingHandle = false;
        this.isDraggingLabel = false;
        this.draggedHandleIndex = -1;
        this.dragStart = null;
        this.hasDragged = false;
        this.pressedZoneId = null;
        this.gestures.reset();
        this.overlayTransforms.reset();
        this.setDragInteractionLock(false);
        this.clearSnapPreview();
        this.updateCursor(mapPos || this.dragStart || { x: 0, y: 0 });
    }

    cancel() {
        this.isDragging = false;
        this.isDraggingHandle = false;
        this.isDraggingLabel = false;
        this.dragStart = null;
        this.gestures.reset();
        this.overlayTransforms.reset();
        this.setDragInteractionLock(false);
        this.clearSnapPreview();
    }

    emitLiveZoneUpdate(zone) {
        if (zone && this.manager.onZoneUpdated) {
            this.manager.onZoneUpdated(zone, { live: true });
        }
    }

    /**
     * Find if a handle is at the given point
     */
    findHandleAtPoint(point) {
        const zone = this.gestures.editableZone();
        if (!zone) return -1;

        const handleSize = 12 / this.core.zoom; // Slightly larger hit area

        return ZoneGeometry.handles(zone).findIndex(handle =>
            Math.abs(point.x - handle.x) < handleSize && Math.abs(point.y - handle.y) < handleSize);
    }

    dragHandle(mapPos) {
        const zone = this.manager.getSelectedZone();
        if (!zone) return;
        const snappedPos = this.core.snapToGrid(mapPos);

        this.hasDragged = true;
        this.gestures.insertNewPoint(zone);

        if (zone.shape === 'circle') {
            zone.radius = Utils.distance({ x: zone.cx, y: zone.cy }, snappedPos);
        } else if (zone.shape === 'rectangle' && this.draggedHandleIndex >= 0) {
            // Resize rectangle from corners
            const handleIndex = this.draggedHandleIndex;
            const oldX = zone.x;
            const oldY = zone.y;
            const oldRight = zone.x + zone.width;
            const oldBottom = zone.y + zone.height;

            // 0=topLeft, 1=topRight, 2=bottomRight, 3=bottomLeft
            if (handleIndex === 0) {
                zone.x = Math.min(snappedPos.x, oldRight - 5);
                zone.y = Math.min(snappedPos.y, oldBottom - 5);
                zone.width = oldRight - zone.x;
                zone.height = oldBottom - zone.y;
            } else if (handleIndex === 1) {
                zone.y = Math.min(snappedPos.y, oldBottom - 5);
                zone.width = Math.max(snappedPos.x - oldX, 5);
                zone.height = oldBottom - zone.y;
            } else if (handleIndex === 2) {
                zone.width = Math.max(snappedPos.x - oldX, 5);
                zone.height = Math.max(snappedPos.y - oldY, 5);
            } else if (handleIndex === 3) {
                zone.x = Math.min(snappedPos.x, oldRight - 5);
                zone.width = oldRight - zone.x;
                zone.height = Math.max(snappedPos.y - oldY, 5);
            }
        } else if (zone.points && this.draggedHandleIndex >= 0) {
            zone.points[this.draggedHandleIndex] = { x: snappedPos.x, y: snappedPos.y };
        }

        this.syncLineGeometry(zone);
        this.updateSnapPreview(zone, snappedPos);
        this.emitLiveZoneUpdate(zone);
    }

    dragLabel(mapPos) {
        const zone = this.manager.getSelectedZone();
        if (!zone) return;

        const anchor = this.labelUtils.getLabelAnchor(zone);
        if (!anchor) return;

        const labelCenter = {
            x: mapPos.x - (this.labelDragOffset?.x || 0),
            y: mapPos.y - (this.labelDragOffset?.y || 0)
        };

        zone.labelOffsetX = labelCenter.x - anchor.x;
        zone.labelOffsetY = labelCenter.y - anchor.y;
        this.hasDragged = true;
        this.clearSnapPreview();
        this.dragStart = mapPos;
        this.emitLiveZoneUpdate(zone);
    }

    /** Moves the whole selection. The zone under the pointer is the one that snaps. */
    dragZone(mapPos) {
        const zone = this.manager.getZone(this.pressedZoneId) || this.manager.getSelectedZone();
        if (!zone) return;

        this.hasDragged = true;

        const anchor = ZoneGeometry.anchor(zone);
        const snapped = this.getSnappedAnchor(mapPos, this.dragOffset);
        this.manager.getSelectedZones().filter(({ locked }) => !locked)
            .forEach(selected => Utils.offsetZone(selected, snapped.x - anchor.x, snapped.y - anchor.y));
        this.updateSnapPreview(zone, snapped);
        this.dragStart = mapPos;
        this.emitLiveZoneUpdate(this.manager.getSelectedZone());
    }

    getSnappedAnchor(mapPos, offset = { x: 0, y: 0 }) {
        const anchor = {
            x: mapPos.x - offset.x,
            y: mapPos.y - offset.y
        };
        return this.core.snapToGrid(anchor);
    }

    findLabelAtPoint(point) {
        const zone = this.gestures.editableZone();
        return this.labelHitTester.findLabelAtPoint(zone, point);
    }

    findZoneLabelAtPoint(point) {
        return this.labelHitTester.findZoneLabelAtPoint(this.manager.getZones(), point);
    }

    shouldAllowOverlayPointerDown(mapPos, overlay) {
        if (!overlay) return false;

        if (
            overlay.id === this.imageOverlayManager?.selectedOverlayId &&
            (
                this.imageOverlayManager.findRotationHandleAtPoint(mapPos, this.core.zoom) ||
                this.imageOverlayManager.findHandleAtPoint(mapPos, this.core.zoom) !== -1
            )
        ) {
            return true;
        }

        const topLayer = this.findTopLayerAtPoint(mapPos);
        return !topLayer || (topLayer.kind === 'overlay' && topLayer.id === overlay.id);
    }

    findTopLayerAtPoint(point) {
        if (!this.layerOrderService) {
            const overlay = this.imageOverlayManager?.findOverlayAtPoint(point);
            if (overlay) return { kind: 'overlay', id: overlay.id, item: overlay };

            const zone = this.manager.findZoneAtPoint(point, this.core.zoom);
            return zone ? { kind: 'zone', id: zone.id, item: zone } : null;
        }

        const layers = this.layerOrderService.getLayers({ order: 'top-first' });
        for (const layer of layers) {
            if (layer.kind === 'overlay') {
                const overlay = layer.item;
                if (overlay.visible === false || overlay.locked) continue;
                const localPoint = this.imageOverlayManager?.toOverlayLocalPoint(point, overlay);
                if (localPoint && Utils.pointInRect(localPoint, overlay)) {
                    return layer;
                }
                continue;
            }

            if (this.isZoneAtPoint(layer.item, point)) {
                return layer;
            }
        }

        return null;
    }

    isZoneAtPoint(zone, point) {
        return !!zone?.visible && !zone.locked && ZoneGeometry.contains(zone, point, 1 / this.core.zoom);
    }

    syncLineGeometry(zone) {
        if (zone?.shape === 'line' && zone.points?.length >= 2) {
            zone.x1 = zone.points[0].x;
            zone.y1 = zone.points[0].y;
            zone.x2 = zone.points[1].x;
            zone.y2 = zone.points[1].y;
        }
    }

    clearSnapPreview() {
        this.snapPreview = null;
    }

    updateSnapPreview(zone, anchor) {
        if (!this.core.snapEnabled || !zone || !anchor) {
            this.clearSnapPreview();
            return;
        }
        this.snapPreview = this.snapPreviewBuilder.build(zone, anchor);
    }

    updateCursor(mapPos) {
        const container = this.core.container;

        if (this.overlayTransforms.hasActiveInteraction() || this.isDraggingLabel) {
            container.style.cursor = 'grabbing';
            return;
        }

        if (this.imageOverlayManager?.selectedOverlayId && this.imageOverlayManager.findRotationHandleAtPoint(mapPos, this.core.zoom)) {
            container.style.cursor = 'grab';
            return;
        }

        if (this.imageOverlayManager?.selectedOverlayId) {
            const overlayHandleIndex = this.imageOverlayManager.findHandleAtPoint(mapPos, this.core.zoom);
            if (overlayHandleIndex !== -1) {
                container.style.cursor = this.getCornerResizeCursor(overlayHandleIndex);
                return;
            }
        }

        const topLayer = this.findTopLayerAtPoint(mapPos);
        if (topLayer?.kind === 'overlay') {
            container.style.cursor = topLayer.id === this.imageOverlayManager.selectedOverlayId ? 'move' : 'pointer';
            return;
        }

        if (this.manager.selectedZoneId && this.findLabelAtPoint(mapPos)) {
            container.style.cursor = 'grab';
            return;
        }

        const zoneFromLabel = this.findZoneLabelAtPoint(mapPos);
        if (zoneFromLabel) {
            container.style.cursor = this.manager.isSelected(zoneFromLabel.id) ? 'grab' : 'pointer';
            return;
        }

        // Handle
        if (this.manager.selectedZoneId) {
            const zoneHandleIndex = this.findHandleAtPoint(mapPos);
            if (zoneHandleIndex !== -1) {
                const zone = this.manager.getSelectedZone();
                if (zone?.shape === 'rectangle') {
                    container.style.cursor = this.getCornerResizeCursor(zoneHandleIndex);
                } else {
                    container.style.cursor = 'nwse-resize';
                }
                return;
            }
            if (this.gestures.midpointAt(mapPos)) {
                container.style.cursor = 'copy';
                return;
            }
        }

        // Zone
        const zone = topLayer?.kind === 'zone' ? topLayer.item : null;
        if (zone) {
            container.style.cursor = this.manager.isSelected(zone.id) ? 'move' : 'pointer';
        } else {
            container.style.cursor = 'default';
        }
    }

    getCornerResizeCursor(handleIndex) {
        return handleIndex === 0 || handleIndex === 2 ? 'nwse-resize' : 'nesw-resize';
    }
}

// Export for use in other modules
window.SelectTool = SelectTool;
