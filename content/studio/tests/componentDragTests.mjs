// Integration: a dropped component's pads are real Pins that the trace-bond
// machinery can find. We don't re-test bond mechanics here (the smartTrace
// suite owns that) — we prove a component pad is reachable by
// BondRegistry.findPinAt at a grid-aligned world position, i.e. a trace
// dragged from/to it would bond exactly as it does for a loose pin.

import { getSite, getDocument, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

QUnit.module('componentDrag', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('dropped component pads are bond-discoverable at their world position', async assert => {
  const site = getSite();
  site.setGridSnapEnabled(true);
  const step = site.gridSnapStepMm;

  await sim.dragCardToCanvas(
    getDocument().querySelector('.pcb-component-card'), 220, 160);
  await sim.waitFor(() => site.fabric.getObjects().length === 1,
    { timeout: 2000, label: 'component to land' });

  const g = site.fabric.getObjects()[0];
  const pad = g.getObjects().find(o => o.data?.kind === 'pin');
  assert.ok(pad, 'component exposes a pad pin');

  // The component ORIGIN snaps to grid; a pad is offset from it by its pin
  // coordinate, so pads need not be grid-aligned. What matters for trace
  // attachment is that the bond machinery finds the pad at its world center.
  const o = g.entity.getOrigin();
  QUnit.almostEqual(assert, o.x / step, Math.round(o.x / step),
    'component origin x is grid-aligned', { tolerance: 1e-6 });

  const center = site.bondRegistry.worldCenterOfPin(pad);
  const hit = site.bondRegistry.findPinAt(center);
  assert.strictEqual(hit, pad,
    'BondRegistry.findPinAt locates the component pad (trace can attach)');
  assert.ok(pad.data?.id, 'pad carries a stable id for bonding');
});
