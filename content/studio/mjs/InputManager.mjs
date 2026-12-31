// Central input router.
//
// Three responsibilities:
//   1. Parse each tool's declared shortcut once at startup and dispatch
//      keydown to the matching tool. Unmatched keys fall through to
//      currentTool.onKeyDown (Delete/Escape/etc.).
//   2. Forward canvas mouse events to currentTool, EXCEPT when a gesture
//      preempts them (spacebar-drag pan, middle-mouse pan, touch pinch).
//   3. Watch for viewport gestures (wheel, pinch, two-finger touch) and
//      route them to the zoom/pan service tools (site.zoom, site.pan).
//
// The regular tools never know any of this exists — they only ever see
// onMouseDown/Move/Up for normal one-pointer drags inside the canvas.
//
// Shortcut strings: modifiers joined by '+', case-insensitive.
//   'V'            → key 'v'
//   'Ctrl+Shift+Z' → key 'z' with ctrl + shift
//   'Ctrl+='       → key '='
// 'Cmd' / 'Command' / 'Meta' map to the meta modifier. 'Ctrl' is treated as
// ctrl-or-meta when matching, so Mac users get Cmd+Z for free.

export default class InputManager {
  constructor({ site }) {
    this.site = site;
    this.bindings = [];
    this.spaceHeld = false;

    // Window-level listeners attached while a mouse-pan is active so the
    // drag continues even when the pointer leaves the canvas.
    this._winMouseMove = null;
    this._winMouseUp = null;

    // Multi-touch state.
    this._pointers = new Map();   // pointerId → { x, y, type }
    this._gestureActive = false;  // 2+ touch pointers down
    this._gestureMid = null;      // last midpoint, screen px relative to canvas
    this._gestureDist = 0;        // last pinch distance
    this._suppressTool = false;   // ignore currentTool events while true

    this._registerToolShortcuts();
    this._wireKeyboard();
    this._wireCanvas();
    this._wireWheelAndPointer();
  }

  _registerToolShortcuts() {
    for (const tool of Object.values(this.site.tools)) {
      const raw = tool.shortcut;
      if (!raw) continue;
      const list = Array.isArray(raw) ? raw : [raw];
      for (const str of list) {
        this.bindings.push({ rec: parseShortcut(str), tool });
      }
    }
  }

  // Public registration for non-tool shortcuts (menu items, etc.).
  // Returns true if registered, false if skipped (reserved by the browser,
  // handled via native clipboard events, or already bound by a tool).
  register({ shortcut, handler, label }) {
    if (!shortcut || typeof handler !== 'function') return false;
    const rec = parseShortcut(shortcut);
    if (isReserved(rec)) return false;
    if (isNativeClipboard(rec)) return false;
    if (this.bindings.some(b => recEqual(b.rec, rec))) return false;
    this.bindings.push({ rec, handler, label });
    return true;
  }

  _wireKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (isEditableTarget(e.target)) return;

      // Spacebar = pan affordance. Track held state and update the canvas
      // cursor so the user gets visual feedback even before they drag.
      if ((e.code === 'Space' || e.key === ' ') && !e.repeat) {
        this.spaceHeld = true;
        e.preventDefault();
        const el = this.site._canvasEl;
        if (el && !this.site.pan.isActive()) el.dataset.cursor = 'grab';
        return;
      }

      for (const { rec, tool, handler } of this.bindings) {
        if (matches(rec, e)) {
          e.preventDefault();
          e.stopPropagation();
          if (tool) tool.onShortcut();
          else if (handler) handler();
          return;
        }
      }

      const tool = this.site.currentTool;
      if (tool && tool.onKeyDown) tool.onKeyDown(e);
    });

    document.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        this.spaceHeld = false;
        // If we were panning via space, end it (covers space-release during
        // an active drag). Otherwise just restore the resting cursor.
        if (this.site.pan.isActive() && this.site.pan.source() === 'space') {
          this._endMousePan();
        }
        const el = this.site._canvasEl;
        if (el && !this.site.pan.isActive()) delete el.dataset.cursor;
      }
    });
  }

  _wireCanvas() {
    const c = this.site.fabric;

    c.on('mouse:down', (opts) => {
      if (this._suppressTool) return;

      // Right-click → context menu. Auto-select the click target if it's
      // not already part of the active selection; clear selection on empty
      // canvas. Then ask the current tool what items to show.
      if (opts.e && opts.e.button === 2) {
        const fab = this.site.fabric;
        const target = opts.target;
        const active = fab.getActiveObjects();
        if (target && !active.includes(target)) {
          fab.setActiveObject(target);
          fab.requestRenderAll();
        } else if (!target) {
          fab.discardActiveObject();
          fab.requestRenderAll();
        }
        const selection = fab.getActiveObjects();
        const items = this.site.currentTool?.onContextClick?.(opts, selection);
        if (items && items.length) {
          this.site.contextMenu.show(items, { x: opts.e.clientX, y: opts.e.clientY });
        }
        return;
      }

      // Spacebar pan and middle-mouse pan both preempt the current tool.
      if (this.spaceHeld) {
        this._beginMousePan('space', opts.e);
        return;
      }
      if (opts.e && opts.e.button === 1) {
        this._beginMousePan('middle', opts.e);
        return;
      }

      this.site.currentTool?.onMouseDown(opts);
    });

    c.on('mouse:move', (opts) => {
      if (this._suppressTool) return;
      if (this.site.pan.isActive() && this.site.pan.source() !== 'touch') {
        // Window listeners drive the pan once it begins; ignore Fabric's
        // canvas-bounded move events to avoid double updates.
        return;
      }
      this.site.currentTool?.onMouseMove(opts);
    });

    c.on('mouse:up', (opts) => {
      if (this._suppressTool) return;
      if (this.site.pan.isActive() && this.site.pan.source() !== 'touch') {
        return;
      }
      this.site.currentTool?.onMouseUp(opts);
    });
  }

  _wireWheelAndPointer() {
    const canvas = this.site.fabric.upperCanvasEl;
    if (!canvas) return;

    // App-wide: we never want the browser's native context menu. Our own
    // menus (canvas, eventually sidebar, etc.) take over.
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    // Wheel always zooms around the pointer — mouse wheel, pinch, and
    // trackpad two-finger swipe all funnel through the same path. Panning
    // lives on space-drag, middle-mouse, and two-finger touch instead.
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.site.zoom.handleWheelZoom(e, point);
    }, { passive: false });

    // Multi-touch. We track every pointer (mouse, pen, touch) but only enter
    // gesture mode for touch when a second finger goes down.
    canvas.addEventListener('pointerdown', (e) => {
      this._pointers.set(e.pointerId, this._pointerPos(e, canvas));
      if (e.pointerType === 'touch' && this._pointers.size >= 2 && !this._gestureActive) {
        this._enterTouchGesture(canvas);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this._pointers.has(e.pointerId)) return;
      this._pointers.set(e.pointerId, this._pointerPos(e, canvas));
      if (this._gestureActive) this._updateTouchGesture();
    });

    const releasePointer = (e) => {
      if (!this._pointers.has(e.pointerId)) return;
      this._pointers.delete(e.pointerId);
      if (this._gestureActive && this._touchPointers().length < 2) {
        this._exitTouchGesture();
      }
      if (this._pointers.size === 0) {
        // All inputs released — safe to let tools see events again.
        this._suppressTool = false;
      }
    };
    canvas.addEventListener('pointerup', releasePointer);
    canvas.addEventListener('pointercancel', releasePointer);
  }

  // --- Mouse-driven pan (spacebar or middle button) ---

  _beginMousePan(source, e) {
    const pt = { x: e.clientX, y: e.clientY };
    this.site.pan.beginPan(source, pt);

    this._winMouseMove = (mv) => {
      this.site.pan.updatePan({ x: mv.clientX, y: mv.clientY });
    };
    this._winMouseUp = (mu) => {
      // Middle-mouse pan: only end on the middle release. Space pan: any
      // mouseup (it's the drag's release).
      if (source === 'middle' && mu.button !== 1) return;
      this._endMousePan();
    };
    window.addEventListener('mousemove', this._winMouseMove);
    window.addEventListener('mouseup',   this._winMouseUp);
  }

  _endMousePan() {
    this.site.pan.endPan();
    if (this._winMouseMove) window.removeEventListener('mousemove', this._winMouseMove);
    if (this._winMouseUp)   window.removeEventListener('mouseup',   this._winMouseUp);
    this._winMouseMove = null;
    this._winMouseUp = null;

    // Restore the grab cursor if the user is still holding space.
    if (this.spaceHeld && this.site._canvasEl) {
      this.site._canvasEl.dataset.cursor = 'grab';
    }
  }

  // --- Multi-touch gesture (two-finger pinch + pan) ---

  _enterTouchGesture(canvas) {
    this._gestureActive = true;
    this._suppressTool = true;

    // Yank any in-progress drag from the current tool so we don't leave a
    // half-drawn box etc. behind when the second finger lands.
    this.site.currentTool?.cancelDrag?.();
    this.site.fabric.discardActiveObject();
    this.site.fabric.requestRenderAll();

    const pts = this._touchPointers();
    this._gestureMid = midpoint(pts[0], pts[1]);
    this._gestureDist = distance(pts[0], pts[1]);

    // PanTool tracks the midpoint so subsequent updatePan calls compose
    // correctly with zooms.
    this.site.pan.beginPan('touch', this._gestureMid);
  }

  _updateTouchGesture() {
    const pts = this._touchPointers();
    if (pts.length < 2) return;

    const newMid = midpoint(pts[0], pts[1]);
    const newDist = distance(pts[0], pts[1]);

    const ratio = this._gestureDist > 0 ? newDist / this._gestureDist : 1;
    if (ratio !== 1) {
      // Anchor the zoom at the new midpoint, then pan to follow the
      // midpoint's screen movement. Order matters: zoom first so the pan
      // diff is computed in the post-zoom viewport.
      this.site.zoom.zoomBy(ratio, newMid);
    }
    this.site.pan.updatePan(newMid);

    this._gestureMid = newMid;
    this._gestureDist = newDist;
  }

  _exitTouchGesture() {
    this._gestureActive = false;
    this._gestureMid = null;
    this._gestureDist = 0;
    this.site.pan.endPan();
    // Keep _suppressTool true until all pointers release so the lingering
    // finger doesn't read as a fresh drag.
  }

  _touchPointers() {
    const out = [];
    for (const p of this._pointers.values()) {
      if (p.type === 'touch') out.push(p);
    }
    return out;
  }

  _pointerPos(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, type: e.pointerType };
  }
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function parseShortcut(str) {
  const rec = { key: '', ctrl: false, shift: false, alt: false, meta: false };
  const parts = str.split('+').map(s => s.trim()).filter(Boolean);
  for (const p of parts) {
    const lo = p.toLowerCase();
    if (lo === 'ctrl' || lo === 'control') rec.ctrl = true;
    else if (lo === 'shift') rec.shift = true;
    else if (lo === 'alt' || lo === 'option') rec.alt = true;
    else if (lo === 'meta' || lo === 'cmd' || lo === 'command') rec.meta = true;
    else rec.key = p.length === 1 ? lo : p;
  }
  return rec;
}

function matches(rec, e) {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key !== rec.key) return false;
  // Treat Ctrl as Ctrl-or-Cmd so shortcuts declared as 'Ctrl+…' work on macOS.
  const ctrlOrMeta = e.ctrlKey || e.metaKey;
  const wantCtrlOrMeta = rec.ctrl || rec.meta;
  if (wantCtrlOrMeta !== ctrlOrMeta) return false;
  if (rec.shift !== e.shiftKey) return false;
  if (rec.alt !== e.altKey) return false;
  return true;
}

// Shortcuts the browser handles itself (new window/tab/close/reload/etc).
// We skip binding these — preventDefault doesn't reliably suppress them
// in a normal tab. Menus may still display the shortcut text.
const RESERVED = [
  'Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+R', 'Ctrl+L',
  'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+Shift+N',
].map(parseShortcut);

// Cut/Copy/Paste are wired via the browser's native copy/cut/paste events
// in Clipboard.mjs so we get OS-level integration and image paste for free.
// The keydown registry must NOT also bind them or both paths would fire.
const NATIVE_CLIPBOARD = ['Ctrl+X', 'Ctrl+C', 'Ctrl+V'].map(parseShortcut);

function isReserved(rec) {
  return RESERVED.some(r => recEqual(r, rec));
}

function isNativeClipboard(rec) {
  return NATIVE_CLIPBOARD.some(r => recEqual(r, rec));
}

function recEqual(a, b) {
  return a.key === b.key && a.ctrl === b.ctrl && a.shift === b.shift
      && a.alt === b.alt && a.meta === b.meta;
}

export function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
  if (el.isContentEditable) return true;
  // Shoelace inputs are web components that host their own internal input.
  if (tag && tag.startsWith('SL-') && (tag === 'SL-INPUT' || tag === 'SL-TEXTAREA')) return true;
  return false;
}
