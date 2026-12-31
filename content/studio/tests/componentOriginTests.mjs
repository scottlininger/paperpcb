// R2: component internal origin. getOrigin/placeOriginAt world math
// (rotation-aware; scale always 1), back-compat for default-origin defs,
// and that SelectTool grid-snap anchors on the origin for a rotated part.

import { getSite, resetSite } from './host.mjs';

async function inst(site, id) {
  const c = await site.componentLibrary.instantiate(id);
  site.fabric.add(c.shape);
  return c;
}

QUnit.module('componentOrigin', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('default def: origin is the image center (back-compat)', async assert => {
  const site = getSite();
  const c = await inst(site, 'res-0603');     // no def.origin → {0,0}
  c.shape.set({ left: 50, top: 30, angle: 0 });
  const o = c.getOrigin();
  QUnit.almostEqual(assert, o.x, 50, 'origin x = left');
  QUnit.almostEqual(assert, o.y, 30, 'origin y = top');
});

QUnit.testWithAwait('getOrigin honors def.origin offset at angle 0', async assert => {
  const site = getSite();
  const c = await inst(site, 'rotate-none');  // origin {x:4,y:2}
  c.shape.set({ left: 10, top: 20, angle: 0 });
  const o = c.getOrigin();
  QUnit.almostEqual(assert, o.x, 14, 'left + ox');
  QUnit.almostEqual(assert, o.y, 22, 'top + oy');
});

QUnit.testWithAwait('getOrigin applies group rotation', async assert => {
  const site = getSite();
  const c = await inst(site, 'rotate-none');  // origin {4,2}
  c.shape.set({ left: 10, top: 20, angle: 90 });
  // θ=90°: cos=0, sin=1 → x=left+(4·0−2·1)=left−2 ; y=top+(4·1+2·0)=top+4
  const o = c.getOrigin();
  QUnit.almostEqual(assert, o.x, 8,  'rotated origin x', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, o.y, 24, 'rotated origin y', { tolerance: 1e-6 });
});

QUnit.testWithAwait('placeOriginAt is the inverse of getOrigin at 0° and 45°', async assert => {
  const site = getSite();
  const c = await inst(site, 'rotate-45');    // origin {-4,0}
  c.shape.set({ angle: 0 });
  c.placeOriginAt({ x: 17, y: 23 });
  let o = c.getOrigin();
  QUnit.almostEqual(assert, o.x, 17, 'x round-trips @0°', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, o.y, 23, 'y round-trips @0°', { tolerance: 1e-6 });

  c.shape.set({ angle: 45 });
  c.placeOriginAt({ x: -8, y: 12 });
  o = c.getOrigin();
  QUnit.almostEqual(assert, o.x, -8, 'x round-trips @45°', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, o.y, 12, 'y round-trips @45°', { tolerance: 1e-6 });
});

QUnit.testWithAwait('rotated component grid-snaps on its origin', async assert => {
  const site = getSite();
  site.setGridSnapEnabled(true);
  const step = site.gridSnapStepMm;
  site.setTool('select');                     // attaches _snapMoving

  const c = await inst(site, 'rotate-90');    // origin {0,-2}
  c.shape.set({ left: 13.37, top: 9.91, angle: 45 });
  c.shape.setCoords();
  site.fabric.setActiveObject(c.shape);

  // Drive the real SelectTool object:moving handler.
  site.fabric.fire('object:moving', { target: c.shape });

  const o = c.getOrigin();
  QUnit.almostEqual(assert, o.x / step, Math.round(o.x / step),
    'origin x lands on a grid line', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, o.y / step, Math.round(o.y / step),
    'origin y lands on a grid line', { tolerance: 1e-6 });
});
