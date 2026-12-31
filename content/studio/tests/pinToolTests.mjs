// PinTool + Pin entity coverage. Exercises the live editor through the
// sim harness — keyboard shortcut, click placement, undo/redo, metadata
// round-trip through Clipboard, and re-application of the locked-controls
// policy after paste.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';
// Intentionally no `import Pin from ...` — the test page cache-busts test
// modules with a ?v= query string, which yields a *different* Pin class
// identity than the one the iframe's PinTool imported. `instanceof Pin`
// would always be false. Use shape.entity.constructor.kind instead — that's
// the static discriminator we registered on every Entity subclass.

QUnit.module('pinTool', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('pressing P switches to the Pin tool', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  assert.strictEqual(site.currentTool?.id, 'pin', 'currentTool is pin after P');
});

QUnit.testWithAwait('click places a 1.3mm copper pin with pin metadata', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);

  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 1, 'one object on canvas');
  const shape = objs[0];
  assert.strictEqual(shape.type, 'circle', 'pin is a fabric.Circle');
  QUnit.almostEqual(assert, shape.radius, 0.65, 'radius is 0.65mm (1.3mm diameter)');
  assert.strictEqual(shape.data?.kind, 'pin', 'data.kind === "pin"');
  QUnit.almostEqual(assert, shape.data.diameter, 1.3, 'data.diameter === 1.3');
  assert.ok(shape.entity?.constructor?.kind === 'pin', 'shape.entity is a Pin instance');
});

QUnit.testWithAwait('pin has locked scaling/rotation and hidden controls', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);
  const shape = site.fabric.getObjects()[0];

  assert.true(shape.lockScalingX, 'lockScalingX');
  assert.true(shape.lockScalingY, 'lockScalingY');
  assert.true(shape.lockRotation, 'lockRotation');
  const visibility = shape._controlsVisibility || {};
  const handles = ['tl','tr','bl','br','ml','mr','mt','mb','mtr'];
  for (const h of handles) {
    assert.strictEqual(visibility[h], false, `${h} handle hidden`);
  }
});

QUnit.testWithAwait('Pin tool stays active for rapid placement', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);
  assert.strictEqual(site.currentTool?.id, 'pin', 'still in pin tool after one click');
  await sim.canvas.click(180, 100);
  await sim.canvas.click(240, 100);
  assert.strictEqual(site.currentTool?.id, 'pin', 'still in pin tool after three clicks');
  assert.strictEqual(site.fabric.getObjects().length, 3, 'three pins placed');
});

QUnit.testWithAwait('Ctrl+Z undoes a pin add; Ctrl+Shift+Z redoes', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);
  assert.strictEqual(site.fabric.getObjects().length, 1, 'one pin before undo');

  await sim.keyPress('z', { ctrl: true });
  assert.strictEqual(site.fabric.getObjects().length, 0, 'undo removed the pin');
  assert.true(site.commandStack.canRedo(), 'redo available');

  await sim.keyPress('z', { ctrl: true, shift: true });
  assert.strictEqual(site.fabric.getObjects().length, 1, 'redo restored the pin');
  assert.strictEqual(site.fabric.getObjects()[0].data?.kind, 'pin', 'restored shape still has pin metadata');
});

QUnit.testWithAwait('pin scales about its center, not its top-left', async assert => {
  // Pin's onZoomChanged() inflates scaleX/scaleY when the natural rendering
  // would fall below MIN_SCREEN_PX. With a top-left origin, a larger scale
  // grows the circle down-and-right from its top-left corner, shifting the
  // visible center off the placement point. The pivot must be the pin's
  // logical center — so the visual center has to stay locked across changes
  // to the clamp factor.
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(200, 150);

  const shape = site.fabric.getObjects()[0];
  assert.strictEqual(shape.data?.kind, 'pin', 'pin placed');

  const before = shape.getCenterPoint();
  const z = site.fabric.getZoom();

  // Zoom out: clamp factor grows, scaleX/scaleY go up. With center origin
  // this is a no-op for the visual center; with top-left origin it drags.
  site.fabric.setZoom(z * 0.5);
  shape.entity.onZoomChanged(site.fabric.getZoom());
  shape.setCoords();

  assert.ok(shape.scaleX > 1, 'scale clamp is engaged (test is meaningful)');
  const after = shape.getCenterPoint();
  QUnit.almostEqual(assert, after.x, before.x,
    'center x stable across zoom change', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, after.y, before.y,
    'center y stable across zoom change', { tolerance: 1e-6 });
});

QUnit.testWithAwait('zoom rescales pins that live inside a group', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);
  await sim.canvas.click(180, 100);
  await sim.keyPress('v');

  const c = site.fabric;
  c.discardActiveObject();
  c.setActiveObject(new site.Fabric.ActiveSelection(c.getObjects(), { canvas: c }));
  site.groupSelection();
  const group = c.getObjects()[0];
  assert.strictEqual(group.type, 'group', 'one group on canvas');

  // Pick up the current child scale, then zoom way in. A zoom-in past
  // the clamp threshold should drop the child's scaleX back toward 1
  // (natural rendering). If the broadcast skips group children, the
  // child's scaleX will stay frozen at its grouped-time value.
  const childBefore = group.getObjects()[0].scaleX;

  // Zoom to total=50 px/mm — natural pin = 1.3 * 50 = 65px, well above
  // MIN_SCREEN_PX (14.4), so child scaleX should clamp down to 1.
  c.setViewportTransform([50, 0, 0, 50, 0, 0]);
  site._onZoomChanged();

  const childAfterIn = group.getObjects()[0].scaleX;
  assert.notStrictEqual(childAfterIn, childBefore,
    'child scaleX changes when canvas zooms in');
  QUnit.almostEqual(assert, childAfterIn, 1,
    'child scaleX drops to 1 at high zoom (no clamp needed)');

  // The group's bounding box must shrink along with its children at
  // high zoom; otherwise the hit area is a giant invisible halo.
  const widthAtHighZoom = group.width * group.scaleX;
  assert.ok(widthAtHighZoom < 30,
    `group width tightens around natural-sized pins at high zoom (got ${widthAtHighZoom.toFixed(2)}mm)`);

  // Zoom way out — should re-clamp.
  c.setViewportTransform([0.5, 0, 0, 0.5, 0, 0]);
  site._onZoomChanged();
  const childAfterOut = group.getObjects()[0].scaleX;
  QUnit.almostEqual(assert, childAfterOut, 14.4 / (1.3 * 0.5),
    'child scaleX clamps up at low zoom (14.4px / (1.3mm * 0.5px/mm) ≈ 22.15)');
});

QUnit.testWithAwait('copy/paste of a group rebinds Pin entities on each child', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);
  await sim.canvas.click(180, 100);
  await sim.keyPress('v');

  // Select both pins and group them.
  const c = site.fabric;
  const pins = c.getObjects();
  assert.strictEqual(pins.length, 2, 'two pins on canvas before grouping');
  c.discardActiveObject();
  c.setActiveObject(new site.Fabric.ActiveSelection(pins, { canvas: c }));
  site.groupSelection();
  const group = c.getObjects()[0];
  assert.strictEqual(group.type, 'group', 'one group on canvas');

  c.setActiveObject(group);
  site.clipboard.copySelection();
  site.clipboard.paste();
  await sim.waitFor(() => c.getObjects().length === 2, { timeout: 1000 });

  const pasted = c.getObjects()[1];
  assert.strictEqual(pasted.type, 'group', 'pasted top-level is a group');
  const children = pasted.getObjects();
  assert.strictEqual(children.length, 2, 'pasted group has two children');
  for (const child of children) {
    assert.strictEqual(child.data?.kind, 'pin', 'child carries pin kind');
    assert.strictEqual(child.entity?.constructor?.kind, 'pin',
      'child shape has a fresh Pin entity bound after paste');
  }
});

QUnit.testWithAwait('copy/paste a pin round-trips metadata and re-binds an Entity', async assert => {
  const site = getSite();
  await sim.keyPress('p');
  await sim.canvas.click(120, 100);
  await sim.keyPress('v');                     // back to Select so pin is interactable
  const original = site.fabric.getObjects()[0];
  site.fabric.setActiveObject(original);

  site.clipboard.copySelection();
  site.clipboard.paste();
  await sim.waitFor(() => site.fabric.getObjects().length === 2, { timeout: 1000 });

  const pins = site.fabric.getObjects();
  const pasted = pins[1];
  assert.notStrictEqual(pasted, original, 'pasted pin is a distinct object');
  assert.strictEqual(pasted.data?.kind, 'pin', 'pasted carries kind');
  QUnit.almostEqual(assert, pasted.data.diameter, 1.3, 'pasted carries diameter');
  assert.strictEqual(pasted.entity?.constructor?.kind, 'pin', 'pasted shape has a fresh Pin entity');
  assert.true(pasted.lockScalingX && pasted.lockScalingY && pasted.lockRotation,
              'lock flags survived JSON round-trip');
  const visibility = pasted._controlsVisibility || {};
  assert.strictEqual(visibility.tl, false, 'control policy re-applied via adopt (tl hidden)');
  assert.strictEqual(visibility.mtr, false, 'control policy re-applied via adopt (rotation hidden)');
});
