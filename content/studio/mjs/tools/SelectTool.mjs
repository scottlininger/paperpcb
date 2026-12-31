import Tool from './Tool.mjs';
import Trace, { routeOrthogonal, dominanceAxis } from '../entities/Trace.mjs';

// Default tool. Uses Fabric's native selection + transform handles, PLUS the
// smart-trace creation gesture: hover a pin (it highlights), then drag from
// it to another pin to lay a bonded trace. The drag is recognised on
// SelectTool's own pointer hooks so it can suppress Fabric's normal
// selection/drag of the component under the pin.
//
// Move/scale/rotate undo: single-object drags read pre-drag state from
// Fabric's `e.transform.original` on object:modified. ActiveSelection drags
// snapshot per-child poses on mouse:down instead.

const PENDING_STROKE = 'rgba(200, 117, 51, 0.45)';  // translucent copper
const SOLID_STROKE   = '#c87533';                   // copper
const PREVIEW_WIDTH_MM = 1.0;
const HOVER_STROKE = '#3a8dff';
const HOVER_HALO_MM = 0.8;
// Pointer travel (mm) before a pin pointerdown is treated as a trace drag
// rather than a click. Keeps click-to-select working on pins.
const DRAG_THRESHOLD_MM = 0.6;

export default class SelectTool extends Tool {
  constructor(opts) {
    super(opts);
    this.id = 'select';
    this.label = 'Select';
    this.icon = 'arrow_selector_tool';
    this.shortcut = 'V';
    this._asSnapshot = null;
    this._pendingTrace = null;   // pin pointerdown, not yet promoted to a drag
    this._trace = null;          // active trace drag
    this._hoverPinId = null;
    this._hoverRing = null;
    this._savedSelection = null;
  }

  activate() {
    this.fabric.selection = true;
    this.fabric.skipTargetFind = false;
    this.fabric.getObjects().forEach(o => (o.selectable = true, o.evented = true));

    this._onModified = (e) => this._pushMoveCommand(e);
    this.fabric.on('object:modified', this._onModified);

    this._onMoving = (e) => this._snapMoving(e);
    this.fabric.on('object:moving', this._onMoving);

    this._onScaling = (e) => this._snapScaling(e);
    this.fabric.on('object:scaling', this._onScaling);
  }

  deactivate() {
    this.fabric.off('object:modified', this._onModified);
    this.fabric.off('object:moving', this._onMoving);
    this.fabric.off('object:scaling', this._onScaling);
    this._abortTrace();
    this._setHover(null);
    this.fabric.discardActiveObject();
    this.fabric.requestRenderAll();
    this._asSnapshot = null;
  }

  // ---------------- smart-trace gesture ----------------

  onMouseDown(opts) {
    const target = opts.target;
    const reg = this.site.bondRegistry;
    const p = this.fabric.getPointer(opts.e);
    const pin = reg?.findPinNear(p);

    if (pin) {
      // Take over: cancel any transform/selection Fabric set up for the
      // component under the pin so it doesn't move, and arm a pending trace.
      this.fabric._currentTransform = null;
      this.fabric.discardActiveObject();
      this._savedSelection = this.fabric.selection;
      this.fabric.selection = false;
      this._setHover(null);
      this._asSnapshot = null;
      this._pendingTrace = {
        fromPinId: pin.data.id,
        fromCenter: reg.worldCenterOfPin(pin),
        downMm: { x: p.x, y: p.y },
      };
      return;
    }

    // Normal selection. Only snapshot for ActiveSelection — single-object
    // drags use e.transform.original on object:modified instead.
    if (target && target.type === 'activeSelection') {
      this._asSnapshot = target.getObjects().map(obj => ({ obj, ...this._capturePose(obj) }));
    } else {
      this._asSnapshot = null;
    }
  }

  onMouseMove(opts) {
    const p = this.fabric.getPointer(opts.e);

    if (this._trace) {
      this._updateTracePreview(p);
      return;
    }
    if (this._pendingTrace) {
      const dx = p.x - this._pendingTrace.downMm.x;
      const dy = p.y - this._pendingTrace.downMm.y;
      if (dx * dx + dy * dy >= DRAG_THRESHOLD_MM * DRAG_THRESHOLD_MM) {
        this._beginTraceDrag(p);
      }
      return;
    }

    // Hover highlight — only when idle (no button held; a held button is a
    // normal component drag, which we leave to Fabric).
    if (opts.e && opts.e.buttons) { this._setHover(null); return; }
    this._setHover(this.site.bondRegistry?.findPinNear(p) ?? null);
  }

  onMouseUp(opts) {
    if (this._trace) {
      const t = this._trace;
      this._removePreview();
      this._trace = null;
      this._restoreSelection();

      const reg = this.site.bondRegistry;
      const p = this.fabric.getPointer(opts.e);
      const target = reg.findPinNear(p, { excludePinId: t.fromPinId });
      if (target && target.data.id !== t.fromPinId) {
        const tc = reg.worldCenterOfPin(target);
        // Distinct pins that happen to share a world point can't make a
        // visible wire — discard.
        if (tc.x !== t.fromCenter.x || tc.y !== t.fromCenter.y) {
          const lead = t.leadingAxis ?? dominanceAxis(tc, t.fromCenter);
          this._commitTrace(t.fromPinId, target.data.id, lead);
        }
      }
      return;
    }

    if (this._pendingTrace) {
      // Click on a pin without dragging → select the pin's top-level object
      // (the component for a grouped pin, or the pin itself if loose).
      const pt = this._pendingTrace;
      this._pendingTrace = null;
      this._restoreSelection();
      const pinShape = this.site.bondRegistry?.findPinShapeById(pt.fromPinId);
      const top = pinShape ? this._topLevelAncestor(pinShape) : null;
      if (top && top.selectable !== false) {
        this.fabric.setActiveObject(top);
        this.fabric.requestRenderAll();
      }
      return;
    }
    // Normal select drags record undo via object:modified, not here.
  }

  cancelDrag() {
    // Touch-pinch / other preemption: drop any in-progress trace + the AS
    // snapshot so a later object:modified doesn't push a bogus move.
    this._abortTrace();
    this._asSnapshot = null;
  }

  onKeyDown(e) {
    if (e.key === 'Escape') {
      if (this._trace || this._pendingTrace) {
        e.preventDefault();
        this._abortTrace();
      }
      return;
    }
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    const active = this.fabric.getActiveObjects();
    if (!active.length) return;
    e.preventDefault();
    this.site.deleteObjects(active);
  }

  _beginTraceDrag(p) {
    const t = this._pendingTrace;
    this._pendingTrace = null;
    const preview = new this.Fabric.Polyline(
      [{ x: t.fromCenter.x, y: t.fromCenter.y }, { x: p.x, y: p.y }],
      {
        fill: '',
        stroke: PENDING_STROKE,
        strokeWidth: PREVIEW_WIDTH_MM,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
        objectCaching: false,
        selectable: false,
        evented: false,
        excludeFromExport: true,
        originX: 'left',
        originY: 'top',
        data: { transient: true, layer: 'backTraces' },
      });
    this.fabric.add(preview);
    this._trace = { ...t, leadingAxis: null, targetPinId: null, preview };
    this._updateTracePreview(p);
  }

  _updateTracePreview(p) {
    const t = this._trace;
    if (!t || !t.preview) return;
    const reg = this.site.bondRegistry;
    const target = reg.findPinNear(p, { excludePinId: t.fromPinId });
    const end = target ? reg.worldCenterOfPin(target) : this.site.snapPoint(p.x, p.y);

    if (t.leadingAxis === null && (end.x !== t.fromCenter.x || end.y !== t.fromCenter.y)) {
      t.leadingAxis = dominanceAxis(end, t.fromCenter);
    }
    const lead = t.leadingAxis ?? dominanceAxis(end, t.fromCenter);
    const verts = routeOrthogonal(t.fromCenter, end, lead);
    t.targetPinId = target?.data.id ?? null;

    t.preview.set({
      points: verts.map(v => ({ x: v.x, y: v.y })),
      stroke: target ? SOLID_STROKE : PENDING_STROKE,
    });
    if (typeof t.preview.setBoundingBox === 'function') t.preview.setBoundingBox(true);
    t.preview.dirty = true;
    t.preview.setCoords();
    this.fabric.requestRenderAll();
  }

  _commitTrace(aPinId, bPinId, leadingAxis) {
    const reg = this.site.bondRegistry;
    const trace = new Trace({ site: this.site, Fabric: this.Fabric, aPinId, bPinId, leadingAxis });

    const add = () => {
      this.fabric.add(trace.shape);
      const pa = reg.findPinShapeById(aPinId);
      const pb = reg.findPinShapeById(bPinId);
      if (pa) reg.bond(trace, 0, pa);
      if (pb) reg.bond(trace, 1, pb);
      trace.deriveAndApply();
      this.site.restackByLayer();
      this.fabric.requestRenderAll();
    };
    const remove = () => {
      reg.unbond(trace, 0);
      reg.unbond(trace, 1);
      this.fabric.discardActiveObject();
      this.fabric.remove(trace.shape);
      this.fabric.requestRenderAll();
    };

    add();
    this.fabric.setActiveObject(trace.shape);
    this.fabric.requestRenderAll();
    this.site.commandStack.push({ label: 'Add Trace', do: add, undo: remove });
  }

  _abortTrace() {
    this._removePreview();
    this._trace = null;
    this._pendingTrace = null;
    this._restoreSelection();
  }

  _removePreview() {
    if (this._trace?.preview) {
      this.fabric.remove(this._trace.preview);
      this.fabric.requestRenderAll();
    }
  }

  _restoreSelection() {
    if (this._savedSelection != null) {
      this.fabric.selection = this._savedSelection;
      this._savedSelection = null;
    } else {
      this.fabric.selection = true;
    }
  }

  _topLevelAncestor(shape) {
    let o = shape;
    while (o.group) o = o.group;
    return o;
  }

  // ---------------- hover highlight ----------------

  _setHover(pinShape) {
    const id = pinShape?.data?.id ?? null;
    if (id === this._hoverPinId) {
      if (pinShape && this._hoverRing) this._positionHoverRing(pinShape);
      return;
    }
    this._hoverPinId = id;
    if (!pinShape) {
      if (this._hoverRing) {
        this.fabric.remove(this._hoverRing);
        this._hoverRing = null;
        this.fabric.requestRenderAll();
      }
      return;
    }
    if (!this._hoverRing) {
      this._hoverRing = new this.Fabric.Circle({
        fill: '',
        stroke: HOVER_STROKE,
        strokeWidth: 0.4,
        originX: 'center', originY: 'center',
        selectable: false,
        evented: false,
        excludeFromExport: true,
        hoverCursor: 'crosshair',
        data: { transient: true, layer: 'frontTraces' },
      });
    } else if (!this.fabric.getObjects().includes(this._hoverRing)) {
      // re-add below
    }
    this._positionHoverRing(pinShape);
    if (!this.fabric.getObjects().includes(this._hoverRing)) {
      this.fabric.add(this._hoverRing);
    }
    this.fabric.requestRenderAll();
  }

  _positionHoverRing(pinShape) {
    const reg = this.site.bondRegistry;
    const c = reg.worldCenterOfPin(pinShape);
    const rVisual = (pinShape.data.diameter ?? 1.3) / 2 * (pinShape.scaleX ?? 1);
    this._hoverRing.set({
      left: c.x, top: c.y,
      radius: rVisual + HOVER_HALO_MM,
    });
    this._hoverRing.setCoords();
  }

  // ---------------- normal select: snapping + undo ----------------

  onContextClick(_opts, selection) {
    const clipboard = this.site.clipboard;
    const hasSelection = selection.length > 0;
    const canPaste = clipboard.hasContent();
    const canGroup = selection.length >= 2;
    const canUngroup = selection.some(o => o.type === 'group');

    const items = [];
    if (hasSelection) {
      items.push({ label: 'Cut',  icon: 'content_cut',
                   action: () => clipboard.cutSelection() });
      items.push({ label: 'Copy', icon: 'content_copy',
                   action: () => clipboard.copySelection() });
    }
    if (!hasSelection) {
      items.push({ label: 'Paste', icon: 'content_paste',
                   disabled: !canPaste,
                   action: () => clipboard.paste() });
      items.push({ label: 'Paste in Place', icon: 'keep',
                   disabled: !canPaste,
                   action: () => clipboard.pasteInPlace() });
    }
    if (canGroup || canUngroup) {
      items.push({ separator: true });
      if (canGroup) items.push({ label: 'Group', icon: 'group_work',
                                 action: () => this.site.groupSelection() });
      if (canUngroup) items.push({ label: 'Ungroup', icon: 'splitscreen',
                                   action: () => this.site.ungroupSelection() });
    }
    const canConvert = selection.length >= 2 ||
      selection.some(o => o.type === 'group');
    if (canConvert) {
      items.push({ separator: true });
      items.push({ label: 'Convert to Component…', icon: 'memory',
                   action: () => this.site.openConvertWizard(selection) });
    }
    if (hasSelection) {
      items.push({ separator: true });
      items.push({ label: 'Delete', icon: 'delete', danger: true,
                   action: () => this.site.deleteObjects(selection) });
    }

    const anyEnabled = items.some(i => !i.separator && !i.disabled);
    return anyEnabled ? items : null;
  }

  // Fabric fires object:moving on every pointer step during a drag. Quantize
  // the target's position by snapping its logical anchor, then translate the
  // whole target by that delta (keeps ActiveSelection children offsets).
  _snapMoving(e) {
    if (!this.site.gridSnapEnabled) return;
    const t = e?.target;
    if (!t) return;

    const anchor = this._snapAnchor(t);
    const { dx, dy } = this.site.snapDelta(anchor.x, anchor.y);
    if (dx === 0 && dy === 0) return;
    t.set({ left: t.left + dx, top: t.top + dy });
    t.setCoords();
  }

  _snapAnchor(t) {
    if (t.entity?.getOrigin) return t.entity.getOrigin();
    const entAnchor = this.site.worldEntityOriginOf(t);
    if (entAnchor) return entAnchor;
    if (t.originX === 'center' && t.originY === 'center') {
      return { x: t.left, y: t.top };
    }
    const w = (t.width  ?? 0) * (t.scaleX ?? 1);
    const h = (t.height ?? 0) * (t.scaleY ?? 1);
    return { x: (t.left ?? 0) + w / 2, y: (t.top ?? 0) + h / 2 };
  }

  // Fabric fires object:scaling on every pointer step while a resize handle
  // is dragged. Snap the moving edge(s) to the grid while leaving the anchor
  // edge untouched, then back out scaleX/scaleY + origin offset. Skips
  // rotated objects (edge-snap is only well-defined when axis-aligned).
  _snapScaling(e) {
    if (!this.site.gridSnapEnabled) return;
    const t = e?.target;
    if (!t) return;
    if (((t.angle ?? 0) % 360) !== 0) return;
    const corner = e.transform?.corner;
    if (!corner) return;

    const w = (t.width ?? 0) * (t.scaleX ?? 1);
    const h = (t.height ?? 0) * (t.scaleY ?? 1);
    if (w <= 0 || h <= 0) return;

    const ox = t.originX === 'center' ? 0.5 : t.originX === 'right'  ? 1 : 0;
    const oy = t.originY === 'center' ? 0.5 : t.originY === 'bottom' ? 1 : 0;

    let x0 = t.left - w * ox;
    let y0 = t.top  - h * oy;
    let x1 = x0 + w;
    let y1 = y0 + h;

    const moveL = corner.includes('l');
    const moveR = corner.includes('r');
    const moveT = corner.includes('t');
    const moveB = corner.includes('b');

    if (moveL) x0 = this.site.snapValue(x0);
    if (moveR) x1 = this.site.snapValue(x1);
    if (moveT) y0 = this.site.snapValue(y0);
    if (moveB) y1 = this.site.snapValue(y1);

    const newW = x1 - x0;
    const newH = y1 - y0;

    const next = {};
    if ((moveL || moveR) && newW > 0 && t.width > 0) {
      next.scaleX = newW / t.width;
      next.left = x0 + newW * ox;
    }
    if ((moveT || moveB) && newH > 0 && t.height > 0) {
      next.scaleY = newH / t.height;
      next.top = y0 + newH * oy;
    }
    if (!Object.keys(next).length) return;
    t.set(next);
    t.setCoords();
  }

  _capturePose(obj) {
    return {
      left: obj.left, top: obj.top,
      scaleX: obj.scaleX, scaleY: obj.scaleY,
      angle: obj.angle,
    };
  }

  _pushMoveCommand(e) {
    const target = e?.target;
    if (!target) return;
    // A trace's geometry changes go through its own 'Edit Trace' command
    // (segment-handle drags); object:modified also fires for those, but the
    // trace is movement-locked, so never record a 'Move' for it.
    if (target.data?.kind === 'trace') return;

    let before;
    if (target.type === 'activeSelection') {
      if (!this._asSnapshot) return;
      before = this._asSnapshot;
      this._asSnapshot = null;
    } else {
      const orig = e.transform && e.transform.original;
      if (!orig) return;
      before = [{
        obj: target,
        left: orig.left, top: orig.top,
        scaleX: orig.scaleX, scaleY: orig.scaleY,
        angle: orig.angle,
      }];
    }

    const after = before.map(({ obj }) => ({ obj, ...this._capturePose(obj) }));

    const changed = after.some((a, i) => {
      const b = before[i];
      return a.left !== b.left || a.top !== b.top
          || a.scaleX !== b.scaleX || a.scaleY !== b.scaleY
          || a.angle !== b.angle;
    });
    if (!changed) return;

    const reg = this.site.bondRegistry;
    const apply = (state) => {
      for (const s of state) {
        s.obj.set({ left: s.left, top: s.top, scaleX: s.scaleX, scaleY: s.scaleY, angle: s.angle });
        s.obj.setCoords();
      }
      // Undo/redo of a move/rotate sets poses directly (no Fabric event), so
      // re-derive any bonded traces so they follow on undo/redo too.
      reg?.refollow(state.map(s => s.obj));
      this.fabric.requestRenderAll();
    };

    this.site.commandStack.push({
      label: 'Move',
      do: () => apply(after),
      undo: () => apply(before),
    });
  }
}
