// Input simulation against the editor iframe.
//
// Every helper is async so tests await uniformly, even when the underlying
// dispatch is synchronous. This keeps the API stable as we add genuinely
// async paths (Shoelace menus, IText editing, etc.).
//
// Event constructors are pulled from the iframe's window so `instanceof`
// checks inside the editor see the right prototype chain.

import { getWindow, getDocument, getSite } from './host.mjs';
import { DEFAULT_GRID_MM } from '../mjs/units.mjs';

// Direction vectors in mm space (for grid-coord helpers below).
// Y axis grows downward in canvas mm-space, same as screen px.
export const RIGHT = Object.freeze({ dx:  1, dy:  0 });
export const LEFT  = Object.freeze({ dx: -1, dy:  0 });
export const DOWN  = Object.freeze({ dx:  0, dy:  1 });
export const UP    = Object.freeze({ dx:  0, dy: -1 });

// Grid step in mm. Re-exported so tests can compose offsets cleanly,
// e.g. `sim.GRID * 2` for "two cells."
export const GRID = DEFAULT_GRID_MM;

// ---------------- timing primitives ----------------

export async function sleep(ms) {
  await new Promise(r => setTimeout(r, ms));
}

export async function tick() {
  const w = getWindow();
  await new Promise(r => w.requestAnimationFrame(() => r()));
}

export async function ticks(n) {
  for (let i = 0; i < n; i++) await tick();
}

export async function waitFor(predicate, opts = {}) {
  const { timeout = 1000, interval = 16, label = 'condition' } = opts;
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    let value;
    try { value = predicate(); } catch { value = false; }
    if (value) return value;
    await sleep(interval);
  }
  throw new Error(`waitFor timed out after ${timeout}ms: ${label}`);
}

// ---------------- keyboard ----------------

const KEY_CODES = {
  ' ': 'Space', 'Enter': 'Enter', 'Escape': 'Escape', 'Tab': 'Tab',
  'Backspace': 'Backspace', 'Delete': 'Delete',
  'ArrowUp': 'ArrowUp', 'ArrowDown': 'ArrowDown',
  'ArrowLeft': 'ArrowLeft', 'ArrowRight': 'ArrowRight',
};

function buildKeyInit(key, opts) {
  const isChar = key.length === 1;
  const code = KEY_CODES[key] || (isChar
    ? (/[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : 'Digit' + key)
    : key);
  return {
    key, code,
    bubbles: true, cancelable: true,
    ctrlKey: !!opts.ctrl,
    shiftKey: !!opts.shift,
    altKey: !!opts.alt,
    metaKey: !!opts.meta,
  };
}

function keyTarget(opts) {
  // InputManager attaches to document, so the body is fine as a default —
  // events bubble there regardless. Tests can override for editable-target
  // exercises (sl-input, etc.).
  return opts.target || getDocument().body;
}

export async function keyDown(key, opts = {}) {
  const w = getWindow();
  const ev = new w.KeyboardEvent('keydown', buildKeyInit(key, opts));
  keyTarget(opts).dispatchEvent(ev);
}

export async function keyUp(key, opts = {}) {
  const w = getWindow();
  const ev = new w.KeyboardEvent('keyup', buildKeyInit(key, opts));
  keyTarget(opts).dispatchEvent(ev);
}

export async function keyPress(key, opts = {}) {
  await keyDown(key, opts);
  await keyUp(key, opts);
}

// ---------------- mouse ----------------

function resolveTarget(target) {
  if (!target) throw new Error('sim mouse: target is required');
  if (typeof target === 'string') {
    const el = getDocument().querySelector(target);
    if (!el) throw new Error(`sim mouse: selector '${target}' matched nothing`);
    return el;
  }
  return target;
}

function buildMouseInit(target, x, y, opts) {
  const rect = target.getBoundingClientRect();
  return {
    bubbles: true, cancelable: true,
    button: opts.button == null ? 0 : opts.button,
    buttons: opts.buttons == null ? (opts.button === 2 ? 2 : 1) : opts.buttons,
    clientX: rect.left + x,
    clientY: rect.top + y,
    ctrlKey: !!opts.ctrl,
    shiftKey: !!opts.shift,
    altKey: !!opts.alt,
    metaKey: !!opts.meta,
  };
}

async function dispatchMouse(type, target, x, y, opts) {
  const el = resolveTarget(target);
  const w = getWindow();
  const ev = new w.MouseEvent(type, buildMouseInit(el, x, y, opts));
  el.dispatchEvent(ev);
  return ev;
}

export async function mouseDown(target, x, y, opts = {}) {
  return dispatchMouse('mousedown', target, x, y, opts);
}

export async function mouseMove(target, x, y, opts = {}) {
  return dispatchMouse('mousemove', target, x, y, opts);
}

export async function mouseUp(target, x, y, opts = {}) {
  return dispatchMouse('mouseup', target, x, y, opts);
}

export async function click(target, x, y, opts = {}) {
  await mouseDown(target, x, y, opts);
  await mouseUp(target, x, y, opts);
  await dispatchMouse('click', target, x, y, opts);
}

export async function rightClick(target, x, y, opts = {}) {
  const merged = { ...opts, button: 2, buttons: 2 };
  await mouseDown(target, x, y, merged);
  await dispatchMouse('contextmenu', target, x, y, merged);
  await mouseUp(target, x, y, merged);
}

export async function drag(target, x1, y1, x2, y2, opts = {}) {
  const steps = opts.steps == null ? 6 : opts.steps;
  await mouseDown(target, x1, y1, opts);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await mouseMove(target, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, opts);
  }
  await mouseUp(target, x2, y2, opts);
}

// ---------------- context menu ----------------

// ContextMenu mounts a single floating host on document.body and shows it
// in response to a right-click. These helpers query that host and trigger
// items the same way Shoelace would.
export const contextMenu = {
  el() {
    return getDocument().querySelector('.pcb-context-menu-floating');
  },
  isOpen() {
    const el = this.el();
    return !!el && el.style.display !== 'none';
  },
  items() {
    const el = this.el();
    if (!el || el.style.display === 'none') return [];
    return [...el.querySelectorAll('sl-menu-item')].map(mi => ({
      // The icon prefix is a child element whose textContent is the Material
      // Symbols ligature ('content_cut' etc.) — strip it by reading only the
      // item's direct text children.
      label: [...mi.childNodes]
        .filter(n => n.nodeType === 3 /* TEXT_NODE */)
        .map(n => n.textContent)
        .join('')
        .trim(),
      disabled: mi.hasAttribute('disabled'),
      element: mi,
    }));
  },
  async click(label) {
    const item = this.items().find(i => i.label === label);
    if (!item) throw new Error(`sim.contextMenu: no item labelled '${label}'`);
    if (item.disabled) throw new Error(`sim.contextMenu: '${label}' is disabled`);
    const menu = item.element.closest('sl-menu');
    const w = getWindow();
    const ev = new w.CustomEvent('sl-select', {
      bubbles: true, composed: true,
      detail: { item: item.element },
    });
    menu.dispatchEvent(ev);
  },
};

// ---------------- sidebar → canvas drag ----------------

// Simulate dragging a sidebar component card onto the canvas at the given
// CSS-px coords inside the upperCanvasEl. The DragController listens at
// the window level for move/up, so we dispatch those on the iframe window.
export async function dragCardToCanvas(cardEl, canvasX, canvasY, opts = {}) {
  const w = getWindow();
  const cardRect = cardEl.getBoundingClientRect();
  const startX = cardRect.left + cardRect.width / 2;
  const startY = cardRect.top + cardRect.height / 2;

  const site = getSite();
  const cEl = site.fabric.upperCanvasEl;
  const cRect = cEl.getBoundingClientRect();
  const endX = cRect.left + canvasX;
  const endY = cRect.top + canvasY;

  const down = new w.MouseEvent('mousedown', {
    bubbles: true, cancelable: true, button: 0, buttons: 1,
    clientX: startX, clientY: startY,
  });
  cardEl.dispatchEvent(down);

  const steps = opts.steps == null ? 6 : opts.steps;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = startX + (endX - startX) * t;
    const y = startY + (endY - startY) * t;
    const mv = new w.MouseEvent('mousemove', {
      bubbles: true, cancelable: true, buttons: 1,
      clientX: x, clientY: y,
    });
    w.dispatchEvent(mv);
  }
  const up = new w.MouseEvent('mouseup', {
    bubbles: true, cancelable: true, button: 0, buttons: 0,
    clientX: endX, clientY: endY,
  });
  w.dispatchEvent(up);
}

// ---------------- grid-coord helpers ----------------
//
// The base canvas/keyboard helpers above speak in upper-canvas CSS px
// and individual key names — fine for primitive interactions, but they
// turn tests into puzzles about pixel arithmetic. The helpers below
// let tests describe what the *user* does in the same units they'd
// reason about (mm + grid cells + direction names):
//
//   await sim.gridClick(10, 10);                         // user clicks at (10mm, 10mm)
//   await sim.gridDrag(10, 10, 10 + 2*sim.GRID, 10);     // drag right 2 grid cells
//   await sim.dragInDirection(10, 10, sim.RIGHT, 2);     // same, by direction + cells
//   await sim.dragTrace(pinA, pinB);                     // smart trace: drag pin->pin
//
// All inputs are in mm; the helper converts through the iframe's
// current viewport transform to land on the right upper-canvas pixel.

// Convert a mm point (canvas-space) to upper-canvas CSS pixels. Reads
// the iframe's current viewport transform so the helper still works
// if a test has changed the zoom; `resetSite` pins it to PX_PER_MM
// before each test for determinism.
function mmToCanvasPx(mmX, mmY) {
  const vt = getSite().fabric.viewportTransform;
  return { x: mmX * vt[0] + vt[4], y: mmY * vt[3] + vt[5] };
}

export async function gridClick(mmX, mmY, opts) {
  const p = mmToCanvasPx(mmX, mmY);
  return click(canvas.el(), p.x, p.y, opts);
}

export async function gridDrag(mmX0, mmY0, mmX1, mmY1, opts) {
  const a = mmToCanvasPx(mmX0, mmY0);
  const b = mmToCanvasPx(mmX1, mmY1);
  return drag(canvas.el(), a.x, a.y, b.x, b.y, opts);
}

export async function dragInDirection(mmX, mmY, direction, cells, opts) {
  const endX = mmX + direction.dx * cells * GRID;
  const endY = mmY + direction.dy * cells * GRID;
  return gridDrag(mmX, mmY, endX, endY, opts);
}

// Tool selection. Goes through the public setTool API rather than
// pretending to click the toolbar button, which would require knowing
// the button's DOM position. Tests that specifically want to exercise
// the toolbar click path should hit the button directly.
export async function setTool(id) {
  getSite().setTool(id);
}

// Smart trace: with the Select tool active, drag from one pin's world
// center to another's. Mirrors the user gesture (hover pin, press, drag to
// another pin, release). Accepts pin fabric shapes (or {shape}) or explicit
// [x, y] mm endpoints. Returns after the drag; the new trace, if created,
// is the active object.
export async function dragTrace(from, to, opts) {
  const site = getSite();
  await setTool('select');
  const a = pinCenter(site, from);
  const b = pinCenter(site, to);
  return gridDrag(a.x, a.y, b.x, b.y, opts);
}

function pinCenter(site, ref) {
  if (Array.isArray(ref)) return { x: ref[0], y: ref[1] };
  const shape = ref?.shape ?? ref;
  return site.bondRegistry.worldCenterOfPin(shape);
}

// ---------------- canvas conveniences ----------------

// Fabric routes pointer events through upperCanvasEl. Coords are in CSS px
// relative to that element — Fabric's getPointer() then maps them back to
// the (mm-scaled) viewport.
export const canvas = {
  el() { return getSite().fabric.upperCanvasEl; },
  async click(x, y, opts)              { return click(this.el(), x, y, opts); },
  async rightClick(x, y, opts)         { return rightClick(this.el(), x, y, opts); },
  async drag(x1, y1, x2, y2, opts)     { return drag(this.el(), x1, y1, x2, y2, opts); },
  async mouseDown(x, y, opts)          { return mouseDown(this.el(), x, y, opts); },
  async mouseMove(x, y, opts)          { return mouseMove(this.el(), x, y, opts); },
  async mouseUp(x, y, opts)            { return mouseUp(this.el(), x, y, opts); },
};
