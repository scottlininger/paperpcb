// Snap-to-grid coverage. Exercises the pure helpers on site, the override
// path, and the three places snap is applied at the system boundary:
// PinTool placement, SelectTool live move, and Clipboard paste (rigid
// translation that preserves relative offsets even when the source is
// off-grid).

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';
import { DEFAULT_GRID_MM, PX_PER_MM } from '../mjs/units.mjs';

const STEP = DEFAULT_GRID_MM;       // 2.54mm
const CSS_PER_MM = PX_PER_MM;       // resetSite() pins viewport at PX_PER_MM identity

function snap(v) { return Math.round(v / STEP) * STEP; }

QUnit.module('snap', {
  beforeEach() {
    resetSite();
    getSite().setGridSnapEnabled(true);
    getSite().setGridSnapOverrideMm(null);
  },
});

QUnit.test('snapValue / snapPoint round to the grid step', assert => {
  const site = getSite();
  QUnit.almostEqual(assert, site.snapValue(0), 0, 'zero stays zero');
  QUnit.almostEqual(assert, site.snapValue(1.27), STEP, 'half-step rounds up to one step');
  QUnit.almostEqual(assert, site.snapValue(1.26), 0, 'just-under-half rounds down to zero');
  QUnit.almostEqual(assert, site.snapValue(-1.27), -0, 'negative half-step rounds toward zero by 1');
  const p = site.snapPoint(3.0, 5.0);
  QUnit.almostEqual(assert, p.x, snap(3.0), 'x snapped');
  QUnit.almostEqual(assert, p.y, snap(5.0), 'y snapped');
});

QUnit.test('snap is a no-op when disabled', assert => {
  const site = getSite();
  site.setGridSnapEnabled(false);
  QUnit.almostEqual(assert, site.snapValue(3.14159), 3.14159, 'pass-through with snap off');
  const p = site.snapPoint(3.14, 9.81);
  QUnit.almostEqual(assert, p.x, 3.14, 'x pass-through');
  QUnit.almostEqual(assert, p.y, 9.81, 'y pass-through');
});

QUnit.test('setGridSnapOverrideMm changes the step; null restores default', assert => {
  const site = getSite();
  site.setGridSnapOverrideMm(STEP / 2);
  QUnit.almostEqual(assert, site.gridSnapStepMm, STEP / 2, 'override active');
  // 0.7mm is closer to 1.27 (half-step) than to 0 with the override.
  QUnit.almostEqual(assert, site.snapValue(0.7), STEP / 2, 'rounds to override step');
  site.setGridSnapOverrideMm(null);
  QUnit.almostEqual(assert, site.gridSnapStepMm, STEP, 'override cleared');
});

QUnit.testWithAwait('PinTool snaps placement to the grid', async assert => {
  const site = getSite();
  await sim.keyPress('p');

  // Click at 40 CSS px = 10mm canvas. Snap of 10mm → 10.16mm (round(10/2.54)=4).
  await sim.canvas.click(40, 40);
  const shape = site.fabric.getObjects()[0];
  QUnit.almostEqual(assert, shape.left, snap(40 / CSS_PER_MM), 'pin x snapped');
  QUnit.almostEqual(assert, shape.top,  snap(40 / CSS_PER_MM), 'pin y snapped');
});

QUnit.testWithAwait('PinTool does not snap when grid snap is off', async assert => {
  const site = getSite();
  site.setGridSnapEnabled(false);
  await sim.keyPress('p');
  await sim.canvas.click(41, 39);          // deliberately non-multiple coords
  const shape = site.fabric.getObjects()[0];
  QUnit.almostEqual(assert, shape.left, 41 / CSS_PER_MM, 'pin x un-snapped');
  QUnit.almostEqual(assert, shape.top,  39 / CSS_PER_MM, 'pin y un-snapped');
});

QUnit.testWithAwait('SelectTool quantizes object:moving live', async assert => {
  const site = getSite();

  // Place a pin on-grid, then synthesize a Fabric object:moving event that
  // sets a deliberately off-grid position. The handler should pull it back.
  await sim.keyPress('p');
  await sim.canvas.click(40, 40);
  await sim.keyPress('v');                 // back to Select so the handler is wired

  const shape = site.fabric.getObjects()[0];
  // Nudge to a known off-grid spot, then fire the event Fabric would fire
  // mid-drag. Pin uses center origin, so left/top is the snap anchor.
  shape.set({ left: 20.5, top: 30.5 });
  site.fabric.fire('object:moving', { target: shape });

  QUnit.almostEqual(assert, shape.left, snap(20.5), 'live snap to nearest x gridline');
  QUnit.almostEqual(assert, shape.top,  snap(30.5), 'live snap to nearest y gridline');
});

QUnit.testWithAwait('SelectTool quantizes object:scaling live (box resize)', async assert => {
  const site = getSite();
  const { Fabric } = site;
  await sim.keyPress('v');                  // Select tool wires the handler

  // On-grid box. Simulate Fabric mid-drag of the bottom-right handle:
  // scale grows so the right/bottom edges sit off-grid. The anchor
  // (top-left) must stay pinned; the dragged edges must snap.
  const rect = new Fabric.Rect({ left: 2 * STEP, top: 2 * STEP, width: 20, height: 20, fill: '#888' });
  site.fabric.add(rect);
  site.fabric.setActiveObject(rect);

  rect.set({ scaleX: 1.37, scaleY: 1.11 });
  site.fabric.fire('object:scaling', { target: rect, transform: { corner: 'br' } });

  const right = rect.left + rect.width * rect.scaleX;
  const bottom = rect.top + rect.height * rect.scaleY;
  QUnit.almostEqual(assert, rect.left, 2 * STEP, 'left anchor unchanged');
  QUnit.almostEqual(assert, rect.top, 2 * STEP, 'top anchor unchanged');
  QUnit.almostEqual(assert, right, snap(right), 'right edge on grid');
  QUnit.almostEqual(assert, bottom, snap(bottom), 'bottom edge on grid');

  // Top-left handle: opposite (bottom-right) edge must stay anchored.
  const rect2 = new Fabric.Rect({ left: 5 * STEP, top: 5 * STEP, width: 20, height: 20, fill: '#888' });
  site.fabric.add(rect2);
  site.fabric.setActiveObject(rect2);
  const anchorR = 5 * STEP + 20;
  const anchorB = 5 * STEP + 20;
  rect2.set({ left: 5 * STEP - 1.3, top: 5 * STEP - 0.8, scaleX: 1.065, scaleY: 1.04 });
  site.fabric.fire('object:scaling', { target: rect2, transform: { corner: 'tl' } });

  QUnit.almostEqual(assert, rect2.left, snap(rect2.left), 'left edge on grid');
  QUnit.almostEqual(assert, rect2.top, snap(rect2.top), 'top edge on grid');
  QUnit.almostEqual(assert, rect2.left + rect2.width * rect2.scaleX, anchorR, 'right edge stays anchored');
  QUnit.almostEqual(assert, rect2.top + rect2.height * rect2.scaleY, anchorB, 'bottom edge stays anchored');
});

QUnit.testWithAwait('object:scaling snap is a no-op when grid snap is off', async assert => {
  const site = getSite();
  const { Fabric } = site;
  site.setGridSnapEnabled(false);
  await sim.keyPress('v');

  const rect = new Fabric.Rect({ left: 3, top: 3, width: 20, height: 20, fill: '#888' });
  site.fabric.add(rect);
  site.fabric.setActiveObject(rect);
  rect.set({ scaleX: 1.3, scaleY: 1.2 });
  site.fabric.fire('object:scaling', { target: rect, transform: { corner: 'br' } });

  QUnit.almostEqual(assert, rect.scaleX, 1.3, 'scaleX untouched with snap off');
  QUnit.almostEqual(assert, rect.scaleY, 1.2, 'scaleY untouched with snap off');
});

QUnit.testWithAwait('paste rigidly translates so the first object lands on grid, preserving relative offsets', async assert => {
  const site = getSite();
  const c = site.fabric;
  const { Fabric } = site;

  // Build a payload with two pins that are off-grid relative to the grid
  // origin AND offset from each other by an arbitrary delta. After paste
  // (with snap on), the first pin should be on grid; the second should
  // be exactly that same delta away from it.
  const Pin = (await import('../mjs/entities/Pin.mjs?v=' + Date.now())).default;
  const a = new Pin({ site, Fabric, x: 0.7, y: 0.7 }).shape;
  const b = new Pin({ site, Fabric, x: 0.7 + 3.3, y: 0.7 + 2.1 }).shape;
  c.add(a); c.add(b);

  c.discardActiveObject();
  c.setActiveObject(new Fabric.ActiveSelection([a, b], { canvas: c }));
  site.clipboard.copySelection();

  // Delete the originals so we can inspect the pasted pair alone.
  c.discardActiveObject();
  c.remove(a); c.remove(b);

  site.clipboard.paste();
  await sim.waitFor(() => c.getObjects().length === 2, { timeout: 1000 });

  // Paste wraps multi-object payloads in an ActiveSelection, which rewrites
  // children's left/top into selection-local coords. Discard it so we
  // inspect each shape's world coords.
  c.discardActiveObject();

  const objs = c.getObjects();
  const p0 = objs[0], p1 = objs[1];
  QUnit.almostEqual(assert, p0.left, snap(p0.left), 'first pasted lands on x gridline');
  QUnit.almostEqual(assert, p0.top,  snap(p0.top),  'first pasted lands on y gridline');
  // Relative offset preserved (matches the source delta exactly).
  QUnit.almostEqual(assert, p1.left - p0.left, 3.3, 'relative dx preserved');
  QUnit.almostEqual(assert, p1.top  - p0.top,  2.1, 'relative dy preserved');
});

QUnit.testWithAwait('paste with snap off keeps the un-snapped nudge', async assert => {
  const site = getSite();
  const c = site.fabric;
  const { Fabric } = site;

  const Pin = (await import('../mjs/entities/Pin.mjs?v=' + Date.now())).default;
  const a = new Pin({ site, Fabric, x: 10, y: 10 }).shape;
  c.add(a);
  c.setActiveObject(a);
  site.clipboard.copySelection();

  site.setGridSnapEnabled(false);
  site.clipboard.paste();
  await sim.waitFor(() => c.getObjects().length === 2, { timeout: 1000 });

  const pasted = c.getObjects()[1];
  // Nudge is one grid step (re-purposed PASTE_NUDGE_MM); with snap off the
  // pasted coord is exactly source + step, not snapped further.
  QUnit.almostEqual(assert, pasted.left, 10 + STEP, 'pasted x = source + one nudge');
  QUnit.almostEqual(assert, pasted.top,  10 + STEP, 'pasted y = source + one nudge');
});

QUnit.testWithAwait(
  'paste of corner-origin rect with odd-grid width lands on grid in both axes',
  async assert => {
    const site = getSite();
    const c = site.fabric;
    const { Fabric } = site;

    // Width = 1 grid step (odd half-grid count), height = 2 grid steps.
    // Pre-fix this triggered a 0.5-grid offset on the axis whose half-size
    // landed between gridlines: anchoring the bbox center on the grid moved
    // obj.left/top off by half the odd dimension. Snap the placement
    // reference (left/top) instead and both axes stay on grid.
    const r = new Fabric.Rect({
      left: 0, top: 0,
      width:  STEP,
      height: STEP * 2,
      originX: 'left', originY: 'top',
      fill: '#888',
    });
    c.add(r);
    c.setActiveObject(r);
    site.clipboard.copySelection();
    site.clipboard.paste();

    await sim.waitFor(() => c.getObjects().length === 2, { timeout: 1000 });
    const pasted = c.getObjects()[1];
    QUnit.almostEqual(assert, pasted.left, snap(pasted.left),
      'pasted left is on grid');
    QUnit.almostEqual(assert, pasted.top,  snap(pasted.top),
      'pasted top is on grid');
    QUnit.almostEqual(assert, pasted.left, STEP, 'pasted x = +1 grid step');
    QUnit.almostEqual(assert, pasted.top,  STEP, 'pasted y = +1 grid step');
  }
);

QUnit.testWithAwait(
  'paste of a group of pins snaps pin centers to grid (not group bbox)',
  async assert => {
    const site = getSite();
    const c = site.fabric;
    const { Fabric } = site;
    const Pin = (await import('../mjs/entities/Pin.mjs?v=' + Date.now())).default;

    // Two pins exactly one grid step apart on the same row. The group's
    // bbox center lands at the midpoint — a half-grid offset — so any
    // snap that uses the bbox as reference will push pin centers off
    // grid by 0.5*STEP after a paste nudge.
    const a = new Pin({ site, Fabric, x: STEP * 2, y: STEP * 2 }).shape;
    const b = new Pin({ site, Fabric, x: STEP * 3, y: STEP * 2 }).shape;
    c.add(a); c.add(b);
    c.discardActiveObject();
    c.setActiveObject(new Fabric.ActiveSelection([a, b], { canvas: c }));
    site.groupSelection();

    site.clipboard.copySelection();
    site.clipboard.paste();

    await sim.waitFor(() => c.getObjects().length === 2, { timeout: 1000 });
    const pastedGroup = c.getObjects()[1];
    assert.strictEqual(pastedGroup.type, 'group', 'pasted is a group');

    // World-space centers of pasted children. Pins inside the group are
    // group-local, so compose with the group's transform.
    const worldOf = (childShape) => {
      const local = childShape.entity?.getOrigin?.()
        ?? { x: childShape.left, y: childShape.top };
      const p = Fabric.util.transformPoint(
        new Fabric.Point(local.x, local.y),
        pastedGroup.calcTransformMatrix(),
      );
      return { x: p.x, y: p.y };
    };
    const w0 = worldOf(pastedGroup._objects[0]);
    const w1 = worldOf(pastedGroup._objects[1]);

    QUnit.almostEqual(assert, w0.x, snap(w0.x), 'pin 0 x on grid');
    QUnit.almostEqual(assert, w0.y, snap(w0.y), 'pin 0 y on grid');
    QUnit.almostEqual(assert, w1.x, snap(w1.x), 'pin 1 x on grid');
    QUnit.almostEqual(assert, w1.y, snap(w1.y), 'pin 1 y on grid');
    QUnit.almostEqual(assert, w1.x - w0.x, STEP, 'pin spacing preserved');
  }
);

QUnit.testWithAwait(
  'SelectTool drag of a group of pins snaps pin centers to grid (not group bbox)',
  async assert => {
    const site = getSite();
    const c = site.fabric;
    const { Fabric } = site;
    const Pin = (await import('../mjs/entities/Pin.mjs?v=' + Date.now())).default;
    await sim.keyPress('v');                  // Select tool wires the handler

    // Two pins one grid step apart on the same row. Group bbox center
    // sits halfway between them — a half-grid offset from any pin
    // center — so snapping the bbox center mid-drag pulls pin centers
    // off grid by 0.5*STEP. (Three pins masks the bug because the
    // middle pin's center coincides with the bbox center.)
    const shapes = [0, 1].map(i =>
      new Pin({ site, Fabric, x: STEP * (2 + i), y: STEP * 2 }).shape);
    shapes.forEach(s => c.add(s));
    c.discardActiveObject();
    c.setActiveObject(new Fabric.ActiveSelection(shapes, { canvas: c }));
    site.groupSelection();
    const group = c.getActiveObject();

    // Nudge to a deliberately off-grid spot, then fire the same event
    // Fabric fires mid-drag. The handler must pull each pin center back.
    group.set({ left: group.left + 0.7, top: group.top + 0.3 });
    c.fire('object:moving', { target: group });

    const worldOf = (childShape) => {
      const local = childShape.entity?.getOrigin?.()
        ?? { x: childShape.left, y: childShape.top };
      const p = Fabric.util.transformPoint(
        new Fabric.Point(local.x, local.y),
        group.calcTransformMatrix(),
      );
      return { x: p.x, y: p.y };
    };
    for (let i = 0; i < group._objects.length; i++) {
      const w = worldOf(group._objects[i]);
      QUnit.almostEqual(assert, w.x, snap(w.x), `pin ${i} x on grid`);
      QUnit.almostEqual(assert, w.y, snap(w.y), `pin ${i} y on grid`);
    }
  }
);
