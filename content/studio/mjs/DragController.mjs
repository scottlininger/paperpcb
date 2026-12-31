// Drag a component card from the sidebar onto the canvas. A tiny DOM ghost
// follows the cursor while off-canvas. The moment the cursor enters the
// canvas we show the REAL component (built async on drag-start) as a
// semi-transparent, non-evented preview that tracks the cursor by its
// def-origin; if the async build hasn't finished yet a lightweight
// placeholder stands in and is swapped for the real group the instant it
// resolves. Release over the canvas finalizes that same instance (no
// rebuild) as an undoable Add; release elsewhere (or Escape) cancels.
//
// Uses plain mouse events rather than HTML5 DnD because the browser-owned
// drag image fights the in-canvas preview swap we want.

import { safeIconName } from './text.mjs';

const PLACEHOLDER_MM = 50;

export default class DragController {
  constructor({ site }) {
    this.site = site;
    this.fabric = site.fabric;
    this.Fabric = site.Fabric;
    this.canvasEl = this.fabric.upperCanvasEl;

    this._state = null;

    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);
    this._onKey = this._onKey.bind(this);
  }

  attach(cardEl, component) {
    cardEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this._start(component, e);
    });
  }

  _start(component, e) {
    if (this._state) this._cancel();
    const state = {
      component, ghost: null,
      preview: null, previewKind: null,   // null | 'placeholder' | 'real'
      resolvedInstance: null,
      overCanvas: false, lastEvent: null,
    };
    this._state = state;
    // Build the real instance now so the decoded image + pins are ready by
    // the time the user drops. `instance` is the awaitable for _commit; the
    // .then promotes the preview to the real group the moment it resolves.
    state.instance = this.site.componentLibrary
      .instantiate(component.id)
      .catch(err => { console.warn('[drag] component build failed', err); return null; });
    state.instance.then(inst => this._onInstanceReady(inst, state));

    this._makeGhost(component);
    this._moveGhost(e.clientX, e.clientY);

    const win = window;
    win.addEventListener('mousemove', this._onMove, true);
    win.addEventListener('mouseup', this._onUp, true);
    win.addEventListener('keydown', this._onKey, true);
  }

  _onMove(e) {
    if (!this._state) return;
    this._state.lastEvent = e;
    const overCanvas = this._isOverCanvas(e);
    this._state.overCanvas = overCanvas;

    if (overCanvas) {
      this._state.ghost?.classList.add('over-canvas');
      // Real preview if the instance is ready; placeholder otherwise.
      if (!this._state.preview) {
        if (this._state.resolvedInstance) this._useRealPreview();
        else this._createPlaceholder();
      } else if (this._state.previewKind === 'placeholder' &&
                 this._state.resolvedInstance) {
        this._useRealPreview();
      }
      this._positionPreview(e);
    } else {
      if (this._state.preview) this._destroyPreview();
      this._state.ghost?.classList.remove('over-canvas');
      this._moveGhost(e.clientX, e.clientY);
    }
  }

  // Async build finished. Guarded by state identity so a late resolve after
  // cancel/commit/another drag is a no-op (the group was never added, or was
  // already removed by _destroyPreview).
  _onInstanceReady(inst, state) {
    if (this._state !== state) return;
    state.resolvedInstance = inst || null;
    if (inst && state.overCanvas && state.previewKind !== 'real') {
      this._useRealPreview();
      if (state.lastEvent) this._positionPreview(state.lastEvent);
    }
  }

  _onUp(e) {
    if (!this._state) return;
    if (this._isOverCanvas(e) && this._state.preview) {
      this._commit(e);
    } else {
      this._cancel();
    }
  }

  _onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this._cancel();
    }
  }

  async _commit(e) {
    const raw = this.fabric.getPointer(e);
    const p = this.site.snapPoint(raw.x, raw.y);
    const realShown = this._state.previewKind === 'real';
    const resolved = this._state.resolvedInstance;
    const pending = this._state.instance;

    if (realShown) resolved.placeOriginAt(p);   // already on canvas
    this._destroyPreview();                      // removes placeholder OR
                                                 // the (reusable) real group
    this._teardown();

    const inst = realShown ? resolved : await pending;
    if (!inst) return;
    const shape = inst.shape;
    if (!realShown) inst.placeOriginAt(p);
    shape.set({ selectable: true, evented: true, opacity: 1 });
    shape.setCoords();
    if (!this.fabric.contains(shape)) this.fabric.add(shape);

    // do() runs only on redo (action already applied); keep it idempotent.
    this.site.commandStack.push({
      label: 'Add Component',
      do: () => {
        if (!this.fabric.contains(shape)) this.fabric.add(shape);
        this.fabric.requestRenderAll();
      },
      undo: () => { this.fabric.remove(shape); this.fabric.requestRenderAll(); },
    });

    this.site.setTool('select');
    this.fabric.setActiveObject(shape);
    this.fabric.requestRenderAll();
  }

  _cancel() {
    if (!this._state) return;
    if (this._state.preview) this._destroyPreview();
    this._teardown();
  }

  _teardown() {
    if (!this._state) return;
    this._destroyGhost();
    window.removeEventListener('mousemove', this._onMove, true);
    window.removeEventListener('mouseup', this._onUp, true);
    window.removeEventListener('keydown', this._onKey, true);
    this._state = null;
  }

  // ---- canvas hit test ----

  _isOverCanvas(e) {
    const r = this.canvasEl.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right
        && e.clientY >= r.top  && e.clientY <= r.bottom;
  }

  // ---- DOM ghost ----

  _makeGhost(component) {
    const el = document.createElement('div');
    el.className = 'pcb-drag-ghost';
    const preview = document.createElement('div');
    preview.className = 'pcb-component-preview';
    const icon = document.createElement('sl-icon');
    icon.name = safeIconName(component.icon);
    preview.appendChild(icon);
    el.appendChild(preview);
    document.body.appendChild(el);
    this._state.ghost = el;
  }

  _moveGhost(clientX, clientY) {
    const g = this._state?.ghost;
    if (!g) return;
    g.style.setProperty('--pcb-ghost-x', `${clientX}px`);
    g.style.setProperty('--pcb-ghost-y', `${clientY}px`);
  }

  _destroyGhost() {
    const g = this._state?.ghost;
    if (g && g.parentNode) g.parentNode.removeChild(g);
    if (this._state) this._state.ghost = null;
  }

  // ---- fabric preview ----

  _createPlaceholder() {
    const { component } = this._state;
    const rect = new this.Fabric.Rect({
      left: 0, top: 0,
      width: PLACEHOLDER_MM, height: PLACEHOLDER_MM,
      fill: 'rgba(178, 144, 217, 0.10)',
      stroke: '#b290d9',
      strokeWidth: 0.2,
      rx: 1, ry: 1,
      originX: 'center', originY: 'center',
    });
    const text = new this.Fabric.IText(component.name, {
      left: 0, top: 0,
      fontSize: 4,
      fontFamily: 'Inter, sans-serif',
      fill: '#e0e2ed',
      originX: 'center', originY: 'center',
    });
    const group = new this.Fabric.Group([rect, text], {
      originX: 'center', originY: 'center',
      selectable: false, evented: false,
      opacity: 0.85,
    });
    this.fabric.add(group);
    this._state.preview = group;
    this._state.previewKind = 'placeholder';
  }

  // Promote the resolved real instance to the live preview. Reuses the very
  // same fabric group that _commit will finalize — no rebuild on drop.
  _useRealPreview() {
    const old = this._state.preview;
    if (old && this._state.previewKind === 'placeholder') {
      this.fabric.remove(old);
    }
    const shape = this._state.resolvedInstance.shape;
    shape.set({ selectable: false, evented: false, opacity: 0.55 });
    this.fabric.add(shape);
    this._state.preview = shape;
    this._state.previewKind = 'real';
  }

  _positionPreview(e) {
    const raw = this.fabric.getPointer(e);
    const p = this.site.snapPoint(raw.x, raw.y);
    if (this._state.previewKind === 'real') {
      // Anchor the def-origin (not the bbox center) under the cursor.
      this._state.resolvedInstance.placeOriginAt(p);
    } else {
      // Placeholder is origin-center; left/top is its bbox center.
      this._state.preview.set({ left: p.x, top: p.y });
      this._state.preview.setCoords();
    }
    this.fabric.requestRenderAll();
  }

  // Removes the preview from the canvas. For a real preview the underlying
  // instance is retained on state.resolvedInstance (reused on re-entry or
  // finalized by _commit); only the canvas membership is dropped.
  _destroyPreview() {
    if (!this._state?.preview) return;
    this.fabric.remove(this._state.preview);
    this._state.preview = null;
    this._state.previewKind = null;
    this.fabric.requestRenderAll();
  }
}
