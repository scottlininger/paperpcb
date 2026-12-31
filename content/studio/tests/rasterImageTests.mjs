// RasterImage entity + clipboard image-paste coverage. Drives the real
// Clipboard._pasteImageBlob() path with a blob built from an offscreen
// canvas of known pixel dimensions, so the 300-DPI scaling math, the
// view-center placement, the free-transform control policy, and the
// registry.adopt() round-trip are all exercised in the iframe realm where
// RasterImage is actually registered.
//
// No `import RasterImage` — test modules are cache-busted with ?v=, giving
// a different class identity than the iframe's. Assert on
// shape.entity.constructor.kind (the static discriminator) instead.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

// 25.4mm per inch / 300 DPI — the mm-per-px scale a pasted bitmap gets.
const EXPECTED_SCALE = 25.4 / 300;

async function pasteImage(site, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#c87533';
  ctx.fillRect(0, 0, w, h);
  const dataURL = cv.toDataURL('image/png');
  const blob = await (await fetch(dataURL)).blob();
  const before = site.fabric.getObjects().length;
  site.clipboard._pasteImageBlob(blob);
  await sim.waitFor(
    () => site.fabric.getObjects().length === before + 1,
    { timeout: 2000 });
  const objs = site.fabric.getObjects();
  return objs[objs.length - 1];
}

QUnit.module('rasterImage', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('paste scales bitmap at 300 DPI (px / 300 * 25.4 mm)', async assert => {
  const site = getSite();
  const shape = await pasteImage(site, 300, 150);

  assert.strictEqual(shape.type, 'image', 'pasted object is a fabric image');
  assert.strictEqual(shape.data?.kind, 'raster-image', 'data.kind === "raster-image"');
  assert.strictEqual(shape.data?.dpi, 300, 'data.dpi === 300');
  QUnit.almostEqual(assert, shape.scaleX, EXPECTED_SCALE, 'scaleX === 25.4/300');
  QUnit.almostEqual(assert, shape.scaleY, EXPECTED_SCALE, 'scaleY === 25.4/300');
  QUnit.almostEqual(assert, shape.width * shape.scaleX, 25.4,
    '300px wide → 25.4mm (1in)');
  QUnit.almostEqual(assert, shape.height * shape.scaleY, 12.7,
    '150px tall → 12.7mm');
});

QUnit.testWithAwait('with snap off, image center sits at the viewport center', async assert => {
  const site = getSite();
  site.setGridSnapEnabled(false);
  const shape = await pasteImage(site, 64, 64);

  assert.strictEqual(shape.originX, 'center', 'origin X is center');
  assert.strictEqual(shape.originY, 'center', 'origin Y is center');

  const vc = site.fabric.getVpCenter();
  const origin = shape.entity.getOrigin();
  QUnit.almostEqual(assert, origin.x, vc.x, 'image center x at viewport center');
  QUnit.almostEqual(assert, origin.y, vc.y, 'image center y at viewport center');
});

QUnit.testWithAwait('with snap on, the image top-left corner is grid-aligned', async assert => {
  const site = getSite();
  site.setGridSnapEnabled(true);
  const step = site.gridSnapStepMm;
  // Non-grid pixel dims so the un-snapped center wouldn't already align.
  const shape = await pasteImage(site, 137, 91);

  const tlX = shape.left - (shape.width  * shape.scaleX) / 2;
  const tlY = shape.top  - (shape.height * shape.scaleY) / 2;
  QUnit.almostEqual(assert, tlX / step, Math.round(tlX / step),
    'top-left x is an integer number of grid steps');
  QUnit.almostEqual(assert, tlY / step, Math.round(tlY / step),
    'top-left y is an integer number of grid steps');
});

QUnit.testWithAwait('pasted image is freely transformable (not locked)', async assert => {
  const site = getSite();
  const shape = await pasteImage(site, 80, 40);

  assert.strictEqual(shape.lockScalingX, false, 'scaling X not locked');
  assert.strictEqual(shape.lockScalingY, false, 'scaling Y not locked');
  assert.strictEqual(shape.lockRotation, false, 'rotation not locked');
  const vis = shape._controlsVisibility || {};
  for (const h of ['tl', 'tr', 'bl', 'br', 'mtr']) {
    assert.strictEqual(vis[h], true, `${h} handle visible`);
  }
});

QUnit.testWithAwait('paste pushes an undoable command', async assert => {
  const site = getSite();
  await pasteImage(site, 32, 32);
  assert.strictEqual(site.fabric.getObjects().length, 1, 'one image on canvas');

  await sim.keyPress('z', { ctrl: true });
  assert.strictEqual(site.fabric.getObjects().length, 0, 'undo removed the image');

  await sim.keyPress('z', { ctrl: true, shift: true });
  assert.strictEqual(site.fabric.getObjects().length, 1, 'redo restored the image');
  assert.strictEqual(site.fabric.getObjects()[0].data?.kind, 'raster-image',
    'restored shape still carries raster-image metadata');
});

QUnit.testWithAwait('copy/paste round-trips and re-binds a RasterImage entity', async assert => {
  const site = getSite();
  const original = await pasteImage(site, 300, 90);
  site.fabric.setActiveObject(original);

  site.clipboard.copySelection();
  site.clipboard.paste();
  await sim.waitFor(() => site.fabric.getObjects().length === 2, { timeout: 1000 });

  const pasted = site.fabric.getObjects()[1];
  assert.notStrictEqual(pasted, original, 'pasted image is a distinct object');
  assert.strictEqual(pasted.data?.kind, 'raster-image', 'pasted carries kind');
  assert.strictEqual(pasted.entity?.constructor?.kind, 'raster-image',
    'pasted shape has a fresh RasterImage entity bound after paste');
  QUnit.almostEqual(assert, pasted.scaleX, EXPECTED_SCALE,
    'DPI scale survived the JSON round-trip');
  assert.strictEqual(pasted.lockScalingX, false,
    'free-transform policy re-applied via adopt');
});
