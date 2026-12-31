// Clipboard integration. Rides on the browser's native copy/cut/paste
// events so Cmd+C on Mac, Ctrl+C elsewhere, and OS image-paste all flow
// through the same code path without us mapping modifier keys.
//
// Two access paths exist:
//   - Native keyboard (Cmd/Ctrl+X/C/V): the document-level event handlers
//     here run. On copy we write our internal payload AND set the OS
//     clipboard via clipboardData. On paste we prefer our custom MIME if
//     present, otherwise fall back to image / text from another app.
//   - Menu / context-menu click: calls cutSelection/copySelection/paste
//     directly. These update the internal payload but cannot synchronously
//     write the OS clipboard (browser security). Menu Paste reads the
//     internal payload only — pasting content copied from another app
//     requires the keyboard shortcut for now.

import { isEditableTarget } from './InputManager.mjs';
import { adopt as adoptEntity } from './entities/registry.mjs';
import RasterImage from './entities/RasterImage.mjs';
import { DEFAULT_GRID_MM } from './units.mjs';
import { checkObjects } from './documentcheck.mjs';

const MIME = 'application/x-pcb-objects';
// One grid step so a paste lands on the next gridline when snap is on, and
// is still visibly offset when snap is off. Matches user perception that
// "one paste = one cell over".
const PASTE_NUDGE_MM = DEFAULT_GRID_MM;

export default class Clipboard {
  constructor({ site }) {
    this.site = site;
    this._payload = null;     // { objects: [...fabric JSON...], summary }
    this._pasteCount = 0;     // grows so repeated paste fans out diagonally
    this._wire();
  }

  hasContent() { return !!this._payload; }

  // ---- Public, callable from menus / context menu ----

  copySelection() {
    const payload = this._captureSelection();
    if (!payload) return;
    this._payload = payload;
    this._pasteCount = 0;
    this.site._refreshMenuEnabled?.();
  }

  cutSelection() {
    const sel = this.site.fabric.getActiveObjects();
    if (!sel.length) return;
    const payload = this._captureSelection();
    if (!payload) return;
    this._payload = payload;
    this._pasteCount = 0;
    this.site._refreshMenuEnabled?.();
    this.site.deleteObjects(sel);
  }

  paste() {
    if (!this._payload) return;
    this._pasteCount += 1;
    this._dropPayload(this._payload, this._pasteCount * PASTE_NUDGE_MM);
  }

  // Drop the captured payload at its original coords — no nudge. Does not
  // touch _pasteCount so the regular-paste cascade is unaffected.
  pasteInPlace() {
    if (!this._payload) return;
    this._dropPayload(this._payload, 0);
  }

  // ---- Native event handlers ----

  _wire() {
    document.addEventListener('copy',  (e) => this._onCopy(e));
    document.addEventListener('cut',   (e) => this._onCut(e));
    document.addEventListener('paste', (e) => this._onPaste(e));
  }

  _onCopy(e) {
    if (isEditableTarget(e.target)) return;
    if (!this.site.fabric.getActiveObjects().length) return;
    e.preventDefault();
    const payload = this._captureSelection();
    if (!payload) return;
    this._payload = payload;
    this._pasteCount = 0;
    this.site._refreshMenuEnabled?.();
    try {
      e.clipboardData.setData(MIME, JSON.stringify(payload));
      e.clipboardData.setData('text/plain', payload.summary);
    } catch {}
  }

  _onCut(e) {
    if (isEditableTarget(e.target)) return;
    const sel = this.site.fabric.getActiveObjects();
    if (!sel.length) return;
    e.preventDefault();
    const payload = this._captureSelection();
    if (!payload) return;
    this._payload = payload;
    this._pasteCount = 0;
    this.site._refreshMenuEnabled?.();
    try {
      e.clipboardData.setData(MIME, JSON.stringify(payload));
      e.clipboardData.setData('text/plain', payload.summary);
    } catch {}
    this.site.deleteObjects(sel);
  }

  _onPaste(e) {
    if (isEditableTarget(e.target)) return;
    const dt = e.clipboardData;
    if (!dt) return;

    const own = dt.getData(MIME);
    if (own) {
      try {
        e.preventDefault();
        // The payload may have been written by another tab, or by anything
        // else that can write the clipboard: check it as a file is checked
        // (research/studio/SECURITY.md "Opened files").
        const payload = JSON.parse(own);
        checkObjects(payload?.objects);
        this._payload = payload;
        this._pasteCount = 1;
        this._dropPayload(this._payload, PASTE_NUDGE_MM);
        return;
      } catch (err) {
        console.warn('[clipboard] bad payload', err);
      }
    }

    for (const item of dt.items || []) {
      if (item.type && item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (blob) this._pasteImageBlob(blob);
        return;
      }
    }
    // Plain text → no-op for now.
  }

  // Drop a pasted bitmap as a RasterImage, centered in the current view.
  // Async: the blob is read to a data URL (so the image's src survives
  // future copy/paste + persistence) and the bitmap has to decode before
  // we know its size. When grid snap is on the image's top-left corner is
  // quantized to the grid (the image's own dimensions stay off-grid).
  _pasteImageBlob(blob) {
    const { fabric: c, Fabric } = this.site;
    const reader = new FileReader();
    reader.onload = async () => {
      let entity;
      try {
        entity = await RasterImage.fromDataURL({
          site: this.site, Fabric, dataURL: reader.result,
        });
      } catch (err) {
        console.warn('[clipboard] image paste failed', err);
        return;
      }
      const shape = entity.shape;
      const center = this._viewCenter();
      shape.set({ left: center.x, top: center.y });
      // With snap on, slide the whole image so its top-left corner lands
      // on the grid. The shape's origin is its center; a freshly pasted
      // image has no rotation, so TL = center - half the displayed size.
      if (this.site.gridSnapEnabled) {
        const halfW = (shape.width  * shape.scaleX) / 2;
        const halfH = (shape.height * shape.scaleY) / 2;
        const { dx, dy } = this.site.snapDelta(
          shape.left - halfW, shape.top - halfH);
        if (dx || dy) shape.set({ left: shape.left + dx, top: shape.top + dy });
      }
      shape.setCoords();
      c.add(shape);
      // Hand off to Select so the image is immediately movable/resizable
      // even if a non-select tool (Pin/Box, which disable selection) was
      // active — same pattern BoxTool/PinTool use after a draw.
      this.site.setTool('select');
      c.setActiveObject(shape);
      c.requestRenderAll();

      this.site.commandStack.push({
        label: 'Paste Image',
        do:   () => { c.add(shape); c.requestRenderAll(); },
        undo: () => {
          c.discardActiveObject();
          c.remove(shape);
          c.requestRenderAll();
        },
      });
    };
    reader.readAsDataURL(blob);
  }

  // Center of the current viewport in scene (mm) space, accounting for
  // pan + zoom. Fabric v6 exposes getVpCenter(); fall back to inverting
  // the viewport transform over the canvas pixel center.
  _viewCenter() {
    const { fabric: c, Fabric } = this.site;
    if (typeof c.getVpCenter === 'function') return c.getVpCenter();
    const inv = Fabric.util.invertTransform(c.viewportTransform);
    return Fabric.util.transformPoint(
      { x: c.getWidth() / 2, y: c.getHeight() / 2 }, inv);
  }

  // ---- Internals ----

  _serialize(objs) {
    return {
      objects: objs.map(o => o.toObject(['data'])),
      summary: objs.map(o => o.type || 'object').join(', '),
    };
  }

  // Snapshot the current selection with absolute canvas coords. A multi-
  // selection's children store left/top relative to the ActiveSelection's
  // center; discarding the selection rewrites them back to canvas space.
  // We rebuild the selection afterwards so UI state is unchanged.
  //
  // Trace handling: a trace travels iff BOTH its bonded pins travel. Traces
  // live on a separate top layer (not inside component groups), so we
  // auto-include any trace whose two endpoint pins are within the selection
  // — even one the user didn't explicitly grab — and we drop a trace (e.g.
  // one selected on its own) whose pins aren't both present.
  _captureSelection() {
    const c = this.site.fabric;
    const sel = c.getActiveObjects();
    if (!sel.length) return null;

    const wasMulti = sel.length > 1;
    if (wasMulti) c.discardActiveObject();

    const pinIds = new Set();
    for (const o of sel) this._collectPinIds(o, pinIds);

    const objs = [];
    for (const o of sel) {
      if (o.data?.kind === 'trace') {
        if (this._traceFullyInside(o, pinIds)) objs.push(o);   // else drop
      } else {
        objs.push(o);
      }
    }
    // Auto-include fully-internal traces the user didn't explicitly select.
    for (const o of c.getObjects()) {
      if (o.data?.kind !== 'trace' || sel.includes(o)) continue;
      if (this._traceFullyInside(o, pinIds)) objs.push(o);
    }

    const payload = objs.length ? this._serialize(objs) : null;

    if (wasMulti) {
      const ActiveSelection = this.site.Fabric.ActiveSelection;
      const restored = new ActiveSelection(sel, { canvas: c });
      c.setActiveObject(restored);
    }
    c.requestRenderAll();
    return payload;
  }

  // Collect the ids of every pin under `obj` (the object itself if it's a
  // pin, plus pins nested in component/plain groups).
  _collectPinIds(obj, out) {
    if (!obj) return;
    if (obj.data?.kind === 'pin' && obj.data.id) out.add(obj.data.id);
    if (Array.isArray(obj._objects)) for (const c of obj._objects) this._collectPinIds(c, out);
  }

  _traceFullyInside(traceShape, pinIds) {
    const eps = traceShape.data?.endpoints;
    return Array.isArray(eps) && eps.length === 2
      && pinIds.has(eps[0]?.pinId) && pinIds.has(eps[1]?.pinId);
  }

  // Placement-reference anchor for shapes that don't carry an Entity (raw
  // rects, groups from a future component drop, etc.). Always returns
  // obj.left/top — that's what we write back when we translate, so snapping
  // it guarantees the written value lands on grid regardless of originX/Y.
  // Snapping the bbox center instead would push corner-origin shapes off
  // the grid by half their odd dimension.
  _anchorOf(obj) {
    return { x: obj.left ?? 0, y: obj.top ?? 0 };
  }

  _dropPayload(payload, nudgeMm) {
    if (!payload || !Array.isArray(payload.objects) || !payload.objects.length) return;

    const { fabric: c, Fabric } = this.site;
    c.discardActiveObject();

    // Deep-clone so each paste is independent, then remap pin ids to fresh
    // values (and rewrite any pasted trace endpoints to match) so the paste
    // bonds its OWN pins rather than colliding with the source's identities.
    const objects = this._remapIds(JSON.parse(JSON.stringify(payload.objects)));

    Fabric.util.enlivenObjects(objects).then(added => {
      for (const obj of added) {
        // Re-bind an Entity wrapper if this shape carries a registered kind.
        // Pin.adopt now PRESERVES the (already-remapped) id; Trace.adopt
        // re-derives geometry once its pins are present.
        adoptEntity(obj, this.site);
        obj.set({
          left: (obj.left || 0) + nudgeMm,
          top:  (obj.top  || 0) + nudgeMm,
        });
        obj.entity?.onZoomChanged?.(c.getZoom());
        obj.setCoords();
        c.add(obj);
      }

      // With snap on, anchor the whole paste on the grid via the first
      // object's logical origin and translate every object by the same
      // delta. Preserves relative offsets — important for cross-tab pastes
      // where the source coords were off-grid.
      let snapDx = 0, snapDy = 0;
      if (added.length && this.site.gridSnapEnabled) {
        const first = added[0];
        const anchor = this.site.worldEntityOriginOf(first)
          ?? this._anchorOf(first);
        const { dx, dy } = this.site.snapDelta(anchor.x, anchor.y);
        snapDx = dx; snapDy = dy;
        if (dx || dy) {
          for (const obj of added) {
            obj.set({ left: obj.left + dx, top: obj.top + dy });
            obj.setCoords();
          }
        }
      }

      // Translate each pasted trace's stored waypoints by the SAME total
      // delta the objects moved (nudge + snap), so a hand-edited path's
      // interior bends travel with the paste instead of staying at the
      // source coords. Waypoints are the editable truth; the rendered
      // vertices re-derive from them + the pasted pins. One-time (not in
      // finalize, which redo replays).
      const totalX = nudgeMm + snapDx, totalY = nudgeMm + snapDy;
      if (totalX || totalY) {
        for (const o of added) {
          const wps = o.data?.kind === 'trace' && o.entity?.data?.waypoints;
          if (wps) {
            o.entity.data.waypoints = wps.map(v => ({ x: v.x + totalX, y: v.y + totalY }));
          }
        }
      }

      // Now that pins are at their final positions, rebuild the bond index
      // from the pasted endpoints and re-derive each pasted trace's geometry
      // (its serialized vertices were the SOURCE positions — derived
      // geometry overrides them, which is why paste never "resets").
      const finalize = () => {
        this.site.bondRegistry.rebuildFromData();
        for (const o of added) {
          if (o.data?.kind === 'trace' && o.entity) o.entity.deriveAndApply();
        }
        this.site.restackByLayer();
        c.requestRenderAll();
      };
      finalize();

      if (added.length === 1) {
        c.setActiveObject(added[0]);
      } else if (added.length > 1) {
        const sel = new Fabric.ActiveSelection(added, { canvas: c });
        c.setActiveObject(sel);
      }
      c.requestRenderAll();

      this.site.commandStack.push({
        label: 'Paste',
        do: () => { added.forEach(o => c.add(o)); finalize(); },
        undo: () => {
          c.discardActiveObject();
          added.forEach(o => c.remove(o));
          this.site.bondRegistry.rebuildFromData();
          c.requestRenderAll();
        },
      });
    });
  }

  // Remap pin identities in a (cloned) payload so a paste gets fresh ids:
  //   - component pins -> `<newInstanceId>:<key>` (new instance id per copy)
  //   - any other pin  -> a fresh uuid
  //   - trace endpoints rewritten through the map; a trace whose pin isn't
  //     in the payload is dropped (can't satisfy the pin-to-pin invariant).
  // Operates on the serialized JSON in place and returns the kept objects.
  _remapIds(objects) {
    const idMap = new Map();

    // Each top-level object owns its pins, so we visit each pin exactly once:
    // a component's pins become `<newInstanceId>:<key>`, every other pin
    // (standalone, or nested in a plain group) gets a fresh uuid.
    for (const obj of objects) {
      if (obj.data?.kind === 'component') {
        const newInst = this._genId();
        if (obj.data) obj.data.instanceId = newInst;
        this._walkJson(obj, node => {
          if (node.data?.kind === 'pin' && node.data.id) {
            const key = node.data.key ?? String(node.data.id).split(':').pop();
            const newId = `${newInst}:${key}`;
            idMap.set(node.data.id, newId);
            node.data.id = newId;
          }
        });
      } else {
        this._walkJson(obj, node => {
          if (node.data?.kind === 'pin' && node.data.id) {
            const newId = this._genId();
            idMap.set(node.data.id, newId);
            node.data.id = newId;
          }
        });
      }
    }

    const out = [];
    for (const obj of objects) {
      if (obj.data?.kind === 'trace') {
        const eps = obj.data.endpoints;
        if (!Array.isArray(eps) || eps.length !== 2) continue;
        const a = idMap.get(eps[0]?.pinId);
        const b = idMap.get(eps[1]?.pinId);
        if (!a || !b) continue;            // a bonded pin wasn't pasted -> drop
        eps[0].pinId = a;
        eps[1].pinId = b;
      }
      out.push(obj);
    }
    return out;
  }

  _walkJson(node, fn) {
    if (!node) return;
    fn(node);
    if (Array.isArray(node.objects)) for (const ch of node.objects) this._walkJson(ch, fn);
  }

  _genId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}
