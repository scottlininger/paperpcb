// Phase 5: right-click → Convert to Component. Drives the programmatic
// convert (not the modal click, to avoid a real file download), plus a
// check that SelectTool exposes the context-menu entry.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';
import { convertSelectionToComponent } from '../mjs/ConvertToComponent.mjs';

async function pasteImage(site, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const x = cv.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, w, h);
  const blob = await (await fetch(cv.toDataURL('image/png'))).blob();
  const before = site.fabric.getObjects().length;
  site.clipboard._pasteImageBlob(blob);
  await sim.waitFor(() => site.fabric.getObjects().length === before + 1,
    { timeout: 2000 });
}

QUnit.module('convertToComponent', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('SelectTool offers Convert for a multi-selection', async assert => {
  const site = getSite();
  const tool = site.tools.select;
  const fake = [{ type: 'rect' }, { type: 'circle' }];
  const items = tool.onContextClick({}, fake);
  assert.ok(items.some(i => i.label === 'Convert to Component…'),
    'context menu includes Convert to Component');
  const none = tool.onContextClick({}, []);
  assert.notOk((none || []).some(i => i.label === 'Convert to Component…'),
    'not offered with an empty selection');
});

QUnit.testWithAwait('convert swaps selection for a registered, reusable component', async assert => {
  const site = getSite();

  await pasteImage(site, 60, 30);
  await sim.setTool('pin');
  await sim.gridClick(40, 40);
  await sim.gridClick(50, 40);
  await sim.setTool('select');

  const originals = site.fabric.getObjects().slice();
  const pinCount = originals.filter(o => o.data?.kind === 'pin').length;
  assert.strictEqual(originals.length, 3, 'image + 2 pins on canvas');
  assert.strictEqual(pinCount, 2, 'two pins');

  const { def } = await convertSelectionToComponent(site, originals,
    { name: 'My Widget', category: 'custom', rotationSnap: 90 });

  // Registered in the Custom catalog.
  const entry = site.componentLibrary.list().find(e => e.id === def.id);
  assert.ok(entry, 'definition registered in the library');
  assert.strictEqual(entry.category, 'custom', 'filed under Custom');
  assert.ok(/^data:image\/png/.test(def.image.embed),
    'non-pin parts rasterized to an embedded PNG');
  assert.strictEqual(def.pins.length, 2, 'pins captured as offsets');

  // R2: origin = first pin's local offset when pins are present, so
  // dragged/dropped components grid-snap on a pin center rather than
  // the bbox top-left corner (which is off-grid by a pin radius).
  QUnit.almostEqual(assert, def.origin.x, def.pins[0].x,
    'origin x = first pin x (local)', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, def.origin.y, def.pins[0].y,
    'origin y = first pin y (local)', { tolerance: 1e-6 });
  // R3: rotation policy from the wizard reaches the live instance.
  assert.strictEqual(def.rotationSnap, 90, 'wizard rotationSnap applied');
  assert.strictEqual(site.fabric.getObjects()[0].snapAngle, 90,
    'converted instance snaps to 90°');

  // Selection swapped for one live Component instance.
  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 1, 'originals replaced by one object');
  const g = objs[0];
  assert.strictEqual(g.entity?.constructor?.kind, 'component',
    'the replacement is a Component');
  assert.strictEqual(g.getObjects().filter(o => o.data?.kind === 'pin').length,
    2, 'component carries both pads');

  // Undoable.
  site.commandStack.undo();
  assert.strictEqual(site.fabric.getObjects().length, 3, 'undo restores originals');
  site.commandStack.redo();
  assert.strictEqual(site.fabric.getObjects().length, 1, 'redo re-applies convert');

  // Reusable: instantiable again from the Custom catalog.
  const again = await site.componentLibrary.instantiate(def.id);
  assert.strictEqual(again.shape.getObjects().filter(o => o.data?.kind === 'pin').length,
    2, 're-instantiated custom component has its pads');
});

QUnit.testWithAwait(
  'converted-from-pins component grid-snaps on a pin center when dragged',
  async assert => {
    const site = getSite();
    const c = site.fabric;
    const { Fabric } = site;
    const { DEFAULT_GRID_MM } = await import('../mjs/units.mjs');
    const Pin = (await import('../mjs/entities/Pin.mjs?v=' + Date.now())).default;
    const STEP = DEFAULT_GRID_MM;
    const snap = v => Math.round(v / STEP) * STEP;

    site.setGridSnapEnabled(true);
    site.setTool('select');                       // wires the snap handler

    // 2x2 grid of pins, all on-grid in world space. The bbox center
    // sits between them — half-grid off any pin center — so the
    // previous behavior (snap bbox top-left corner, which is off-grid
    // by ~pin radius) drifts pins off-grid after a live drag.
    const shapes = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      shapes.push(new Pin({
        site, Fabric,
        x: STEP * (4 + dx), y: STEP * (4 + dy),
      }).shape);
    }
    shapes.forEach(s => c.add(s));

    const { instance } = await convertSelectionToComponent(
      site, shapes, { name: 'Quad', rotationSnap: 90 });

    // Nudge to an off-grid spot, fire the event Fabric fires mid-drag.
    const g = instance.shape;
    g.set({ left: g.left + 0.7, top: g.top + 0.3 });
    c.fire('object:moving', { target: g });

    const pins = g._objects.filter(o => o.data?.kind === 'pin');
    assert.strictEqual(pins.length, 4, 'four pins inside the component');
    for (let i = 0; i < pins.length; i++) {
      const p = Fabric.util.transformPoint(
        new Fabric.Point(pins[i].left, pins[i].top),
        g.calcTransformMatrix(),
      );
      QUnit.almostEqual(assert, p.x, snap(p.x), `pin ${i} x on grid`);
      QUnit.almostEqual(assert, p.y, snap(p.y), `pin ${i} y on grid`);
    }
  }
);

QUnit.testWithAwait(
  'convert of a pre-grouped pin selection extracts pins and grid-snaps on a pin center',
  async assert => {
    const site = getSite();
    const c = site.fabric;
    const { Fabric } = site;
    const { DEFAULT_GRID_MM } = await import('../mjs/units.mjs');
    const Pin = (await import('../mjs/entities/Pin.mjs?v=' + Date.now())).default;
    const STEP = DEFAULT_GRID_MM;
    const snap = v => Math.round(v / STEP) * STEP;

    site.setGridSnapEnabled(true);
    site.setTool('select');

    // Build 4 pins on grid, group them. The selection passed to Convert
    // is the GROUP itself — a single Fabric.Group whose children are
    // the pins (not the pins directly).
    const shapes = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      shapes.push(new Pin({
        site, Fabric,
        x: STEP * (4 + dx), y: STEP * (4 + dy),
      }).shape);
    }
    shapes.forEach(s => c.add(s));
    c.discardActiveObject();
    c.setActiveObject(new Fabric.ActiveSelection(shapes, { canvas: c }));
    site.groupSelection();
    const group = c.getActiveObject();
    assert.strictEqual(group.type, 'group', 'pre-grouped selection');

    const { instance, def } = await convertSelectionToComponent(
      site, [group], { name: 'QuadGrouped' });

    // The 4 pins must survive into the component definition, not get
    // baked into the rasterized image.
    assert.strictEqual(def.pins.length, 4,
      'all 4 pins extracted from the group into def.pins');
    assert.strictEqual(
      instance.shape.getObjects().filter(o => o.data?.kind === 'pin').length,
      4, 'live instance has 4 Pin children');

    // Drag-snap: nudge off grid, fire object:moving, every pin world
    // center must land on a grid line.
    const g = instance.shape;
    g.set({ left: g.left + 0.7, top: g.top + 0.3 });
    c.fire('object:moving', { target: g });
    const livePins = g._objects.filter(o => o.data?.kind === 'pin');
    for (let i = 0; i < livePins.length; i++) {
      const p = Fabric.util.transformPoint(
        new Fabric.Point(livePins[i].left, livePins[i].top),
        g.calcTransformMatrix(),
      );
      QUnit.almostEqual(assert, p.x, snap(p.x), `pin ${i} x on grid`);
      QUnit.almostEqual(assert, p.y, snap(p.y), `pin ${i} y on grid`);
    }
  }
);
