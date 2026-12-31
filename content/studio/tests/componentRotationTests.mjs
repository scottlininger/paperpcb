// R3: per-component rotation policy. rotationSnap absent ⇒ free; 0 ⇒
// locked; N ⇒ snap to N°. Policy re-applied on create/adopt/reconfigure.
// The snap itself is Fabric-native (shape.snapAngle honored by the rotate
// control), so we assert the policy the control reads, plus that scaling
// stays locked.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

async function inst(site, id, params) {
  const c = await site.componentLibrary.instantiate(id, params);
  site.fabric.add(c.shape);
  return c.shape;
}

QUnit.module('componentRotation', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('default part: rotatable, 90° snap, scale locked', async assert => {
  const g = await inst(getSite(), 'res-0603');
  assert.strictEqual(g.lockScalingX, true, 'scaleX locked');
  assert.strictEqual(g.lockScalingY, true, 'scaleY locked');
  assert.strictEqual(g.lockRotation, false, 'rotation allowed');
  assert.strictEqual(g.snapAngle, 90, 'snapAngle 90');
  assert.true(g.isControlVisible('mtr'), 'rotate handle visible');
});

QUnit.testWithAwait('rotationSnap:0 → rotation locked, handle hidden', async assert => {
  const g = await inst(getSite(), 'rotate-none');
  assert.strictEqual(g.lockRotation, true, 'rotation locked');
  assert.strictEqual(g.snapAngle, 0, 'snapAngle 0');
  assert.false(g.isControlVisible('mtr'), 'rotate handle hidden');
});

QUnit.testWithAwait('rotationSnap absent → free rotation', async assert => {
  const g = await inst(getSite(), 'rotate-free');
  assert.strictEqual(g.lockRotation, false, 'rotation allowed');
  assert.strictEqual(g.snapAngle, 0, 'no snap (free)');
  assert.true(g.isControlVisible('mtr'), 'rotate handle visible');
});

QUnit.testWithAwait('rotationSnap:45 → snapAngle 45', async assert => {
  const g = await inst(getSite(), 'rotate-45');
  assert.strictEqual(g.lockRotation, false, 'rotation allowed');
  assert.strictEqual(g.snapAngle, 45, 'snapAngle 45');
});

QUnit.testWithAwait('rotation policy re-applied after copy/paste', async assert => {
  const site = getSite();
  const g = await inst(site, 'rotate-45');
  site.fabric.setActiveObject(g);
  site.clipboard.copySelection();
  site.clipboard.paste();
  await sim.waitFor(() => site.fabric.getObjects().length === 2, { timeout: 1500 });

  const pasted = site.fabric.getObjects()[1];
  assert.strictEqual(pasted.entity?.constructor?.kind, 'component', 're-bound');
  assert.strictEqual(pasted.snapAngle, 45, 'snapAngle survived adopt');
  assert.strictEqual(pasted.lockRotation, false, 'rotation policy re-applied');
});

QUnit.testWithAwait('rotation policy + angle preserved across reconfigure', async assert => {
  const site = getSite();
  const c = await site.componentLibrary.instantiate('rotate-90'); // has `tag` param
  site.fabric.add(c.shape);
  c.shape.set({ angle: 30 });
  c.shape.setCoords();

  await c.reconfigure({ tag: 'changed' });

  assert.strictEqual(c.shape.snapAngle, 90, 'snapAngle re-applied');
  assert.strictEqual(c.shape.lockRotation, false, 'rotation still allowed');
  assert.strictEqual(c.shape.angle, 30, 'angle preserved through reconfigure');
  const label = c.shape.getObjects().find(o => o.data?.kind === 'text');
  assert.strictEqual(label.text, 'changed', 'reconfigure still redrew the label');
});
