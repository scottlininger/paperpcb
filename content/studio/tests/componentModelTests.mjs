// Component model coverage: the declarative + builder definition paths, the
// image/pins/text assembly, pin-id namespacing, the locked control policy,
// and a clipboard round-trip that must re-bind the Component AND its child
// entities. Driven through site.componentLibrary so the test never imports
// Component directly (cache-busted modules have a different class identity
// than the iframe — assert on shape.entity.constructor.kind instead).

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

async function place(site, id, params) {
  const inst = await site.componentLibrary.instantiate(id, params);
  site.fabric.add(inst.shape);
  site.fabric.requestRenderAll();
  return inst.shape;
}

const kindsOf = group =>
  group.getObjects().map(o => o.entity?.constructor?.kind || o.type);

QUnit.module('componentModel', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('declarative def assembles image + pins + label', async assert => {
  const site = getSite();
  const g = await place(site, 'res-0603');

  assert.strictEqual(g.type, 'group', 'instance is a fabric.Group');
  assert.strictEqual(g.data?.kind, 'component', 'group carries component kind');
  assert.strictEqual(g.entity?.constructor?.kind, 'component',
    'a Component entity is bound');
  assert.strictEqual(g.data?.libraryId, 'res-0603', 'libraryId recorded');

  const children = g.getObjects();
  const pins = children.filter(o => o.data?.kind === 'pin');
  const texts = children.filter(o => o.data?.kind === 'text');
  const imgs = children.filter(o => o.type === 'image');
  assert.strictEqual(imgs.length, 1, 'one board image');
  assert.strictEqual(pins.length, 2, 'two pins');
  assert.strictEqual(texts.length, 1, 'one label');
  assert.deepEqual(kindsOf(g).sort(), ['image', 'pin', 'pin', 'text'],
    'children are image + 2 pins + text');
  assert.strictEqual(texts[0].text, '10k', 'label interpolated from default param');
});

QUnit.testWithAwait('board image scaled to its physical mm size', async assert => {
  const site = getSite();
  const g = await place(site, 'res-0603');
  const img = g.getObjects().find(o => o.type === 'image');
  QUnit.almostEqual(assert, img.width * img.scaleX, 1.6, 'image is 1.6mm wide',
    { tolerance: 1e-2 });
  QUnit.almostEqual(assert, img.height * img.scaleY, 0.8, 'image is 0.8mm tall',
    { tolerance: 1e-2 });
});

QUnit.testWithAwait('pin ids are instance-namespaced and unique per instance', async assert => {
  const site = getSite();
  const a = await place(site, 'res-0603');
  const b = await place(site, 'res-0603');
  const idA = a.getObjects().find(o => o.data?.kind === 'pin').data.id;
  const idB = b.getObjects().find(o => o.data?.kind === 'pin').data.id;
  assert.ok(idA.includes(':1'), 'pin id namespaced with key');
  assert.notStrictEqual(idA, idB, 'two instances get distinct pin ids');
});

QUnit.testWithAwait('builder def (ScrewPost) is parametric', async assert => {
  const site = getSite();
  const small = await place(site, 'screw-post');
  QUnit.almostEqual(assert, small.width * small.scaleX, 6,
    'default outerDiameter 6mm', { tolerance: 0.5 });

  const big = await place(site, 'screw-post', { outerDiameter: 10 });
  QUnit.almostEqual(assert, big.width * big.scaleX, 10,
    'param override widens to 10mm', { tolerance: 0.5 });

  const img = big.getObjects().find(o => o.type === 'image');
  assert.ok(/^data:image\/svg\+xml/.test(img.getSrc?.() || img._element?.src || ''),
    'builder generated an inline SVG image');
  assert.strictEqual(big.getObjects().filter(o => o.data?.kind === 'pin').length,
    1, 'screw post has one (bore) pin');
});

QUnit.testWithAwait('instance is movable, scale-locked, 90° rotation by default', async assert => {
  const site = getSite();
  const g = await place(site, 'usb-c');           // ships with rotationSnap:90
  assert.strictEqual(g.lockScalingX, true, 'scaling X locked');
  assert.strictEqual(g.lockScalingY, true, 'scaling Y locked');
  assert.strictEqual(g.lockRotation, false, 'rotation allowed');
  assert.strictEqual(g.snapAngle, 90, 'snaps to 90° increments');
  assert.true(g.isControlVisible('mtr'), 'rotation handle visible');
  assert.notStrictEqual(g.lockMovementX, true, 'movement allowed');
});

QUnit.testWithAwait('clipboard round-trip re-binds Component and child pins', async assert => {
  const site = getSite();
  const g = await place(site, 'res-0603');
  site.fabric.setActiveObject(g);

  site.clipboard.copySelection();
  site.clipboard.paste();
  await sim.waitFor(() => site.fabric.getObjects().length === 2, { timeout: 1500 });

  const pasted = site.fabric.getObjects()[1];
  assert.notStrictEqual(pasted, g, 'pasted is a distinct object');
  assert.strictEqual(pasted.entity?.constructor?.kind, 'component',
    'pasted group re-bound to a Component entity');
  const pins = pasted.getObjects().filter(o => o.data?.kind === 'pin');
  assert.strictEqual(pins.length, 2, 'pin children survived serialization');
  assert.strictEqual(pins[0].entity?.constructor?.kind, 'pin',
    'child pin re-bound to a Pin entity via registry recursion');
  const idG = g.getObjects().find(o => o.data?.kind === 'pin').data.id;
  const idP = pins[0].data.id;
  assert.notStrictEqual(idP, idG, 'pasted pin got a fresh id');
});
