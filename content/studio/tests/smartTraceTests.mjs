// Smart traces (strict pin-to-pin). Step 2: creation gesture + derived
// geometry + bonds. Exercises the live editor via the sim harness.
//
// No `import Trace` (the harness cache-busts test modules, so the class
// identity would differ from the iframe's); we read shape.data /
// shape.entity instead. routeOrthogonal is a pure helper imported without
// the cache-bust query so it matches the editor's copy.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';
import { routeOrthogonal, applyMidDrag, applyQuarterDrag, cleanupVertices }
  from '../mjs/entities/Trace.mjs';

QUnit.module('smartTrace', {
  beforeEach() { resetSite(); },
});

// Place two loose pins on grid and return their fabric shapes.
async function twoPins(site, a = [2 * sim.GRID, 2 * sim.GRID], b = [6 * sim.GRID, 2 * sim.GRID]) {
  await sim.keyPress('p');
  await sim.gridClick(a[0], a[1]);
  await sim.gridClick(b[0], b[1]);
  await sim.setTool('select');
  const pins = site.fabric.getObjects().filter(o => o.data?.kind === 'pin');
  return pins;
}

function traces(site) {
  return site.fabric.getObjects().filter(o => o.data?.kind === 'trace');
}

QUnit.testWithAwait('drag pin->pin creates a trace bonded to both pins', async assert => {
  const site = getSite();
  const [pinA, pinB] = await twoPins(site);

  await sim.dragTrace(pinA, pinB);

  const ts = traces(site);
  assert.strictEqual(ts.length, 1, 'one trace created');
  const trace = ts[0].entity;
  assert.strictEqual(trace.data.endpoints[0].pinId, pinA.data.id, 'endpoint 0 bonds pin A');
  assert.strictEqual(trace.data.endpoints[1].pinId, pinB.data.id, 'endpoint 1 bonds pin B');
  assert.strictEqual(site.bondRegistry.bondOf(trace, 0), pinA.data.id, 'registry index has bond 0');
  assert.strictEqual(site.bondRegistry.bondOf(trace, 1), pinB.data.id, 'registry index has bond 1');
});

QUnit.testWithAwait('geometry is derived from pin centers (no stored absolute coords)',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    const trace = traces(site)[0].entity;

    const ca = site.bondRegistry.worldCenterOfPin(pinA);
    const cb = site.bondRegistry.worldCenterOfPin(pinB);
    const expected = routeOrthogonal(ca, cb, trace.data.leadingAxis);
    // Compare flattened coords (not deepEqual): the trace's vertex objects
    // live in the iframe realm and the expected objects in the test realm,
    // so deepEqual rejects them despite identical numbers.
    const flat = (vs) => vs.flatMap(v => [v.x, v.y]);
    QUnit.almostEqual(assert, flat(trace.data.vertices), flat(expected),
      'vertices == routeOrthogonal(pinA, pinB, leadingAxis)');

    // Re-deriving is idempotent and still matches — proves geometry is a
    // pure function of the (unchanged) pin centers.
    trace.deriveAndApply();
    QUnit.almostEqual(assert, flat(trace.data.vertices), flat(expected),
      'derive is stable / pure');
  });

QUnit.testWithAwait('releasing off any pin creates nothing', async assert => {
  const site = getSite();
  const [pinA] = await twoPins(site);
  // Drag from pin A out into empty space (far from any pin).
  const ca = site.bondRegistry.worldCenterOfPin(pinA);
  await sim.dragTrace(pinA, [ca.x + 10 * sim.GRID, ca.y + 10 * sim.GRID]);
  assert.strictEqual(traces(site).length, 0, 'no trace from a drop in empty space');
});

QUnit.testWithAwait('a zero-length drag on a pin selects it, makes no trace', async assert => {
  const site = getSite();
  const [pinA] = await twoPins(site);
  await sim.dragTrace(pinA, pinA);   // press + release on the same pin
  assert.strictEqual(traces(site).length, 0, 'no trace for a same-pin gesture');
  assert.strictEqual(site.fabric.getActiveObject(), pinA, 'the pin is selected (click)');
});

QUnit.testWithAwait('Add Trace undo removes it + clears bonds; redo restores both',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    const trace = traces(site)[0].entity;

    site.commandStack.undo();
    assert.strictEqual(traces(site).length, 0, 'trace gone after undo');
    assert.strictEqual(site.bondRegistry.bondOf(trace, 0), null, 'bond 0 cleared on undo');
    assert.strictEqual(site.bondRegistry.bondOf(trace, 1), null, 'bond 1 cleared on undo');

    site.commandStack.redo();
    assert.strictEqual(traces(site).length, 1, 'trace back after redo');
    assert.strictEqual(site.bondRegistry.bondOf(trace, 0), pinA.data.id, 'bond 0 restored on redo');
    assert.strictEqual(site.bondRegistry.bondOf(trace, 1), pinB.data.id, 'bond 1 restored on redo');
  });

QUnit.testWithAwait('a created trace renders above its pins (back-trace layer)',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    const top = site.fabric.getObjects().at(-1);
    assert.strictEqual(top.data?.kind, 'trace', 'trace is topmost in the stack');
    assert.strictEqual(top.data?.layer, 'backTraces', 'on the backTraces layer');
  });

// ---- Step 3: follow on move ----

QUnit.module('smartTraceFollow', {
  beforeEach() { resetSite(); },
});

// Endpoints of the (derived) polyline, as flat [x,y] pairs.
function ep0(trace) { const v = trace.data.vertices; return [v[0].x, v[0].y]; }
function epN(trace) { const v = trace.data.vertices; return [v[at(v)].x, v[at(v)].y]; }
function at(arr) { return arr.length - 1; }

async function addComponent(site, originX, originY) {
  const comp = await site.componentLibrary.instantiate(site.components[0].id);
  comp.placeOriginAt({ x: originX, y: originY });
  comp.shape.setCoords();
  site.fabric.add(comp.shape);
  return comp;
}

QUnit.testWithAwait('moving one bonded pin re-routes only its endpoint', async assert => {
  const site = getSite();
  const [pinA, pinB] = await twoPins(site);
  await sim.dragTrace(pinA, pinB);
  const trace = traces(site)[0].entity;
  const cbBefore = site.bondRegistry.worldCenterOfPin(pinB);

  pinA.set({ left: pinA.left - 3 * sim.GRID, top: pinA.top - 2 * sim.GRID });
  pinA.setCoords();
  site.bondRegistry.refollow([pinA]);

  const ca = site.bondRegistry.worldCenterOfPin(pinA);
  QUnit.almostEqual(assert, ep0(trace), [ca.x, ca.y], 'endpoint A followed the moved pin');
  QUnit.almostEqual(assert, epN(trace), [cbBefore.x, cbBefore.y], 'endpoint B stayed put');
});

QUnit.testWithAwait('moving BOTH pins translates the whole trace (both ends follow)',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    const trace = traces(site)[0].entity;

    const dx = 4 * sim.GRID, dy = -3 * sim.GRID;
    for (const p of [pinA, pinB]) { p.set({ left: p.left + dx, top: p.top + dy }); p.setCoords(); }
    site.bondRegistry.refollow([pinA, pinB]);

    const ca = site.bondRegistry.worldCenterOfPin(pinA);
    const cb = site.bondRegistry.worldCenterOfPin(pinB);
    QUnit.almostEqual(assert, ep0(trace), [ca.x, ca.y], 'endpoint A followed');
    QUnit.almostEqual(assert, epN(trace), [cb.x, cb.y], 'endpoint B followed');
  });

QUnit.testWithAwait('dragging a bonded component does NOT accumulate waypoints',
  async assert => {
    // Bug: a trace with a hand-placed bend gathered more and more corners
    // as the component dragged — the connection point got folded into the
    // waypoints each frame. A multi-frame drag must preserve ONLY the
    // user's bend(s); it must not pile up vertices.
    const site = getSite();
    site.setGridSnapEnabled(false);   // exact pin positions, no mid-drag snap noise
    const [pinA, pinB] = await twoPins(site, [4 * G, 4 * G], [12 * G, 4 * G]); // straight
    await sim.dragTrace(pinA, pinB);
    const trace = traces(site)[0].entity;

    // Bend the single segment into a U (two interior corners) and mark edited,
    // the way a mid-handle drag would (the rendered interior becomes the
    // waypoints).
    const bent = cleanupVertices(applyMidDrag(trace.data.vertices, 0, 2 * G, 'y'));
    trace.setWaypoints(bent.slice(1, -1), true);
    const baseCount = trace.data.vertices.length;            // 4 (U)
    const interior = trace.data.vertices.slice(1, -1).map(v => `${v.x},${v.y}`);
    assert.strictEqual(baseCount, 4, 'baseline U has 4 vertices (2 interior bends)');

    // Drag pin A diagonally across many frames, then end the gesture.
    const sx = pinA.left, sy = pinA.top;
    const tx = sx + 5 * G, ty = sy - 3 * G;
    const FRAMES = 10;
    for (let i = 1; i <= FRAMES; i++) {
      pinA.set({ left: sx + (tx - sx) * i / FRAMES, top: sy + (ty - sy) * i / FRAMES });
      pinA.setCoords();
      site.fabric.fire('object:moving', { target: pinA });
    }
    site.fabric.fire('object:modified', { target: pinA });

    // At most one routing elbow may be added to reach the (now off-axis)
    // moved pin; the wire must not balloon with FRAMES.
    assert.ok(trace.data.vertices.length <= baseCount + 1,
      `no accumulation: ${trace.data.vertices.length} vertices <= ${baseCount + 1}`);
    // The user's two bends survive the drag.
    const after = trace.data.vertices.map(v => `${v.x},${v.y}`);
    for (const corner of interior) {
      assert.ok(after.includes(corner), `interior bend ${corner} preserved`);
    }
  });

QUnit.testWithAwait('dragging a component re-routes the endpoint bonded to its pad',
  async assert => {
    const site = getSite();
    const comp = await addComponent(site, 6 * sim.GRID, 6 * sim.GRID);
    const pad = comp.shape.getObjects().find(o => o.data?.kind === 'pin');
    const padC = site.bondRegistry.worldCenterOfPin(pad);

    await sim.keyPress('p');
    await sim.gridClick(padC.x + 8 * sim.GRID, padC.y);
    await sim.setTool('select');
    const loose = site.fabric.getObjects().find(
      o => o.data?.kind === 'pin' && o.data.id !== pad.data.id);

    await sim.dragTrace(pad, loose);
    const trace = traces(site)[0].entity;
    const looseC = site.bondRegistry.worldCenterOfPin(loose);

    // Move the component on-grid and fire the events Fabric would.
    const oldLeft = comp.shape.left, oldTop = comp.shape.top;
    comp.shape.set({ left: oldLeft + 3 * sim.GRID, top: oldTop + 2 * sim.GRID });
    comp.shape.setCoords();
    site.fabric.fire('object:moving', { target: comp.shape });
    site.fabric.fire('object:modified', {
      target: comp.shape,
      transform: { original: { left: oldLeft, top: oldTop, scaleX: 1, scaleY: 1, angle: 0 } },
    });

    const padCNew = site.bondRegistry.worldCenterOfPin(pad);
    QUnit.almostEqual(assert, ep0(trace), [padCNew.x, padCNew.y],
      'pad endpoint followed the component');
    QUnit.almostEqual(assert, epN(trace), [looseC.x, looseC.y],
      'loose endpoint unchanged');
  });

QUnit.testWithAwait('undo/redo of a component move re-derives the bonded trace',
  async assert => {
    const site = getSite();
    const comp = await addComponent(site, 6 * sim.GRID, 6 * sim.GRID);
    const pad = comp.shape.getObjects().find(o => o.data?.kind === 'pin');
    const padC = site.bondRegistry.worldCenterOfPin(pad);

    await sim.keyPress('p');
    await sim.gridClick(padC.x + 8 * sim.GRID, padC.y);
    await sim.setTool('select');
    const loose = site.fabric.getObjects().find(
      o => o.data?.kind === 'pin' && o.data.id !== pad.data.id);
    await sim.dragTrace(pad, loose);
    const trace = traces(site)[0].entity;

    const padC0 = site.bondRegistry.worldCenterOfPin(pad);
    const oldLeft = comp.shape.left, oldTop = comp.shape.top;
    comp.shape.set({ left: oldLeft + 5 * sim.GRID, top: oldTop });
    comp.shape.setCoords();
    site.fabric.fire('object:moving', { target: comp.shape });
    site.fabric.fire('object:modified', {
      target: comp.shape,
      transform: { original: { left: oldLeft, top: oldTop, scaleX: 1, scaleY: 1, angle: 0 } },
    });
    const padC1 = site.bondRegistry.worldCenterOfPin(pad);

    site.commandStack.undo();
    QUnit.almostEqual(assert, ep0(trace), [padC0.x, padC0.y], 'undo re-derives to original pad pos');

    site.commandStack.redo();
    QUnit.almostEqual(assert, ep0(trace), [padC1.x, padC1.y], 'redo re-derives to moved pad pos');
  });

// ---- Step 4: follow on rotate ----

QUnit.module('smartTraceRotate', {
  beforeEach() { resetSite(); },
});

// Every consecutive vertex pair shares an x or a y (Manhattan route).
function isOrthogonal(verts, tol = 1e-6) {
  for (let i = 0; i < verts.length - 1; i++) {
    const a = verts[i], b = verts[i + 1];
    if (Math.abs(a.x - b.x) > tol && Math.abs(a.y - b.y) > tol) return false;
  }
  return true;
}

// A component with one pad, bonded by a trace to a loose pin to its right.
async function compPadTraceLoose(site, angleSeedOriginX = 8 * sim.GRID) {
  const comp = await addComponent(site, angleSeedOriginX, 8 * sim.GRID);
  const pad = comp.shape.getObjects().find(o => o.data?.kind === 'pin');
  const padC = site.bondRegistry.worldCenterOfPin(pad);
  await sim.keyPress('p');
  await sim.gridClick(padC.x + 10 * sim.GRID, padC.y);
  await sim.setTool('select');
  const loose = site.fabric.getObjects().find(
    o => o.data?.kind === 'pin' && o.data.id !== pad.data.id);
  await sim.dragTrace(pad, loose);
  return { comp, pad, loose, trace: traces(site)[0].entity };
}

function rotateComponent(site, comp, deg, fromDeg = 0) {
  const o = { left: comp.shape.left, top: comp.shape.top, scaleX: 1, scaleY: 1, angle: fromDeg };
  comp.shape.set({ angle: deg });
  comp.shape.setCoords();
  site.fabric.fire('object:rotating', { target: comp.shape });
  site.fabric.fire('object:modified', { target: comp.shape, transform: { original: o } });
}

QUnit.testWithAwait('rotating a component keeps the bonded endpoint glued to the pad (90deg)',
  async assert => {
    const site = getSite();
    const { comp, pad, loose, trace } = await compPadTraceLoose(site);
    const looseC = site.bondRegistry.worldCenterOfPin(loose);

    rotateComponent(site, comp, 90);

    const padC = site.bondRegistry.worldCenterOfPin(pad);
    QUnit.almostEqual(assert, ep0(trace), [padC.x, padC.y],
      'pad endpoint sits exactly on the rotated pad center (no gap)');
    QUnit.almostEqual(assert, epN(trace), [looseC.x, looseC.y], 'loose endpoint unchanged');
    assert.ok(isOrthogonal(trace.data.vertices), 'route stays orthogonal after rotation');
  });

QUnit.testWithAwait('endpoint follows the pad to an off-grid position at an arbitrary angle',
  async assert => {
    const site = getSite();
    const { comp, pad, trace } = await compPadTraceLoose(site);

    rotateComponent(site, comp, 37);

    const padC = site.bondRegistry.worldCenterOfPin(pad);
    // Exact center match (the pad is now off-grid; the endpoint must still
    // land on it, not snap to the grid).
    QUnit.almostEqual(assert, ep0(trace), [padC.x, padC.y],
      'endpoint == exact off-grid pad center', { tolerance: 1e-6 });
    assert.ok(isOrthogonal(trace.data.vertices), 'route stays orthogonal');
  });

QUnit.testWithAwait('undo/redo of a rotation re-derives the bonded trace', async assert => {
  const site = getSite();
  const { comp, pad, trace } = await compPadTraceLoose(site);

  const padC0 = site.bondRegistry.worldCenterOfPin(pad);
  rotateComponent(site, comp, 90);
  const padC1 = site.bondRegistry.worldCenterOfPin(pad);

  site.commandStack.undo();
  QUnit.almostEqual(assert, ep0(trace), [padC0.x, padC0.y], 'undo restores pre-rotation endpoint');

  site.commandStack.redo();
  QUnit.almostEqual(assert, ep0(trace), [padC1.x, padC1.y], 'redo restores rotated endpoint');
});

// ---- Step 5: copy/paste with pins (auto-include + id remap) ----

QUnit.module('smartTraceClipboard', {
  beforeEach() { resetSite(); },
});

function pins(site) { return site.fabric.getObjects().filter(o => o.data?.kind === 'pin'); }

async function selectAndCopy(site, shapes) {
  if (shapes.length === 1) {
    site.fabric.setActiveObject(shapes[0]);
  } else {
    site.fabric.setActiveObject(new site.Fabric.ActiveSelection(shapes, { canvas: site.fabric }));
  }
  site.clipboard.copySelection();
}

QUnit.test('_remapIds rewrites pin ids + trace endpoints, drops orphaned traces', assert => {
  const site = getSite();
  const objects = [
    { type: 'group', data: { kind: 'component', instanceId: 'I1' }, objects: [
      { type: 'circle', data: { kind: 'pin', id: 'I1:1', key: '1' } },
      { type: 'circle', data: { kind: 'pin', id: 'I1:2', key: '2' } },
    ] },
    { type: 'circle', data: { kind: 'pin', id: 'u1' } },
    { type: 'polyline', data: { kind: 'trace', endpoints: [{ pinId: 'I1:1' }, { pinId: 'u1' }] } },
    { type: 'polyline', data: { kind: 'trace', endpoints: [{ pinId: 'I1:2' }, { pinId: 'gone' }] } },
  ];
  const out = site.clipboard._remapIds(JSON.parse(JSON.stringify(objects)));

  assert.strictEqual(out.length, 3, 'orphaned trace (missing pin) dropped');
  const comp = out[0], loosePin = out[1], trace = out[2];
  assert.notStrictEqual(comp.data.instanceId, 'I1', 'component got a new instanceId');
  assert.strictEqual(comp.objects[0].data.id, `${comp.data.instanceId}:1`, 'pad 1 renamed to newInst:1');
  assert.notStrictEqual(loosePin.data.id, 'u1', 'loose pin got a fresh id');
  assert.strictEqual(trace.data.endpoints[0].pinId, comp.objects[0].data.id,
    'trace endpoint 0 rewritten to the remapped pad id');
  assert.strictEqual(trace.data.endpoints[1].pinId, loosePin.data.id,
    'trace endpoint 1 rewritten to the remapped loose-pin id');
});

QUnit.testWithAwait('copy/paste two pins + their trace re-links the pasted copy', async assert => {
  const site = getSite();
  const [pinA, pinB] = await twoPins(site);
  await sim.dragTrace(pinA, pinB);
  const origIds = pins(site).map(p => p.data.id);

  // Select just the two pins; the trace is auto-included.
  await selectAndCopy(site, [pinA, pinB]);
  site.clipboard.paste();
  await sim.waitFor(() => traces(site).length === 2, { label: 'paste to land' });

  assert.strictEqual(pins(site).length, 4, 'two pins pasted');
  assert.strictEqual(traces(site).length, 2, 'one trace pasted');

  const newPins = pins(site).filter(p => !origIds.includes(p.data.id));
  assert.strictEqual(newPins.length, 2, 'pasted pins have fresh ids');
  const newIds = newPins.map(p => p.data.id);
  const newTrace = traces(site).map(t => t.entity)
    .find(t => newIds.includes(t.data.endpoints[0].pinId));
  assert.ok(newTrace, 'a pasted trace bonds the pasted pins');
  assert.ok(newIds.includes(newTrace.data.endpoints[1].pinId), 'both endpoints are the pasted pins');

  // Regression: moving a pasted pin re-routes the pasted trace (no reset to
  // the source coords) and leaves the original trace alone.
  const movedPin = newPins[0];
  movedPin.set({ left: movedPin.left + 3 * sim.GRID, top: movedPin.top - 2 * sim.GRID });
  movedPin.setCoords();
  site.bondRegistry.refollow([movedPin]);
  const mc = site.bondRegistry.worldCenterOfPin(movedPin);
  const idx = newTrace.data.endpoints[0].pinId === movedPin.data.id ? 0 : 1;
  const endpoint = idx === 0 ? ep0(newTrace) : epN(newTrace);
  QUnit.almostEqual(assert, endpoint, [mc.x, mc.y], 'pasted trace followed its pasted pin');
});

QUnit.testWithAwait('copying a trace alone is a no-op', async assert => {
  const site = getSite();
  // resetSite doesn't clear the clipboard; start from an empty one so we're
  // asserting about THIS copy, not a payload left by an earlier test.
  site.clipboard._payload = null;
  const [pinA, pinB] = await twoPins(site);
  await sim.dragTrace(pinA, pinB);
  const before = site.fabric.getObjects().length;

  await selectAndCopy(site, [traces(site)[0]]);   // only the trace
  assert.notOk(site.clipboard.hasContent(), 'nothing captured for a lone trace');
  site.clipboard.paste();
  await sim.sleep(50);
  assert.strictEqual(site.fabric.getObjects().length, before, 'paste added nothing');
});

QUnit.testWithAwait('copying a component without the trace\'s other pin drops the wire',
  async assert => {
    const site = getSite();
    const comp = await addComponent(site, 6 * sim.GRID, 6 * sim.GRID);
    const pad = comp.shape.getObjects().find(o => o.data?.kind === 'pin');
    const padC = site.bondRegistry.worldCenterOfPin(pad);
    await sim.keyPress('p');
    await sim.gridClick(padC.x + 8 * sim.GRID, padC.y);
    await sim.setTool('select');
    const loose = pins(site).find(p => p.data.id !== pad.data.id);
    await sim.dragTrace(pad, loose);
    assert.strictEqual(traces(site).length, 1, 'one trace to start');

    // Copy ONLY the component (the loose pin, the trace's other end, is not
    // selected) -> the wire is not part of the paste.
    await selectAndCopy(site, [comp.shape]);
    site.clipboard.paste();
    await sim.waitFor(() => site.fabric.getObjects().filter(o => o.data?.kind === 'component').length === 2,
      { label: 'second component to land' });

    assert.strictEqual(traces(site).length, 1, 'no new trace pasted (its other pin was excluded)');
  });

// ---- Step 6: save/load with bonds ----

QUnit.module('smartTraceSaveLoad', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('serialize -> load preserves the trace, its bonds, and geometry',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    const aId = pinA.data.id, bId = pinB.data.id;

    const doc = site.serializeDocument();
    await site.loadDocument(doc);

    const loadedPins = pins(site);
    assert.strictEqual(loadedPins.length, 2, 'pins reloaded');
    assert.ok(loadedPins.find(p => p.data.id === aId) && loadedPins.find(p => p.data.id === bId),
      'pin ids preserved across load');

    const ts = traces(site);
    assert.strictEqual(ts.length, 1, 'trace reloaded');
    const trace = ts[0].entity;
    assert.strictEqual(site.bondRegistry.bondOf(trace, 0), aId, 'bond 0 rebuilt from file');
    assert.strictEqual(site.bondRegistry.bondOf(trace, 1), bId, 'bond 1 rebuilt from file');

    const la = site.bondRegistry.findPinShapeById(aId);
    const lb = site.bondRegistry.findPinShapeById(bId);
    const ca = site.bondRegistry.worldCenterOfPin(la);
    const cb = site.bondRegistry.worldCenterOfPin(lb);
    QUnit.almostEqual(assert, ep0(trace).concat(epN(trace)),
      [ca.x, ca.y, cb.x, cb.y], 'geometry matches reloaded pin centers');

    // Bond is live: moving a reloaded pin re-routes the trace.
    la.set({ left: la.left - 3 * sim.GRID }); la.setCoords();
    site.bondRegistry.refollow([la]);
    const ca2 = site.bondRegistry.worldCenterOfPin(la);
    QUnit.almostEqual(assert, ep0(trace), [ca2.x, ca2.y], 'reloaded bond follows a moved pin');
  });

QUnit.testWithAwait('a trace referencing a missing pin is dropped on load', async assert => {
  const site = getSite();
  const [pinA, pinB] = await twoPins(site);
  await sim.dragTrace(pinA, pinB);

  const doc = site.serializeDocument();
  const tObj = doc.objects.find(o => o.data?.kind === 'trace');
  tObj.data.endpoints[1].pinId = 'nonexistent-pin';   // corrupt one endpoint

  await site.loadDocument(doc);
  assert.strictEqual(traces(site).length, 0, 'orphaned trace dropped (strict invariant)');
  assert.strictEqual(pins(site).length, 2, 'pins still loaded');
});

QUnit.testWithAwait('a document of another version, or of none, is refused', async assert => {
  const site = getSite();
  const [pinA, pinB] = await twoPins(site);
  await sim.dragTrace(pinA, pinB);
  const doc = site.serializeDocument();
  assert.strictEqual(doc.version, 1);

  for (const version of [undefined, 0, 2, '1']) {
    let threw = false;
    try { await site.loadDocument({ ...doc, version }); } catch { threw = true; }
    assert.true(threw, 'refused: ' + version);
  }
  assert.strictEqual(traces(site).length, 1, 'and the board is as it was');
});

// ---- Step 7: delete / cut / convert cascade ----

QUnit.module('smartTraceCascade', {
  beforeEach() { resetSite(); },
});

function components(site) {
  return site.fabric.getObjects().filter(o => o.data?.kind === 'component');
}

QUnit.testWithAwait('deleting a bonded pin cascade-deletes its trace; undo restores both + bond',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    assert.strictEqual(traces(site).length, 1, 'one trace to start');

    site.deleteObjects([pinA]);
    assert.strictEqual(traces(site).length, 0, 'trace cascade-deleted with its pin');
    assert.strictEqual(pins(site).length, 1, 'the other pin survives');

    site.commandStack.undo();
    assert.strictEqual(traces(site).length, 1, 'trace restored on undo');
    assert.strictEqual(pins(site).length, 2, 'pin restored on undo');
    const trace = traces(site)[0].entity;
    assert.strictEqual(site.bondRegistry.bondOf(trace, 0), pinA.data.id, 'bond to pin A restored');
    assert.strictEqual(site.bondRegistry.bondOf(trace, 1), pinB.data.id, 'bond to pin B restored');
  });

QUnit.testWithAwait('a trace selected together with its pin is not double-removed', async assert => {
  const site = getSite();
  const [pinA, pinB] = await twoPins(site);
  await sim.dragTrace(pinA, pinB);
  const traceShape = traces(site)[0];

  site.deleteObjects([pinA, traceShape]);   // both explicitly selected
  assert.strictEqual(traces(site).length, 0, 'trace gone');

  site.commandStack.undo();
  assert.strictEqual(traces(site).length, 1, 'exactly one trace back (not duplicated)');
  assert.strictEqual(pins(site).length, 2, 'both pins back');
});

QUnit.testWithAwait('deleting a component cascade-deletes its bonded trace; undo restores',
  async assert => {
    const site = getSite();
    const comp = await addComponent(site, 6 * sim.GRID, 6 * sim.GRID);
    const pad = comp.shape.getObjects().find(o => o.data?.kind === 'pin');
    const padC = site.bondRegistry.worldCenterOfPin(pad);
    await sim.keyPress('p');
    await sim.gridClick(padC.x + 8 * sim.GRID, padC.y);
    await sim.setTool('select');
    const loose = pins(site).find(p => p.data.id !== pad.data.id);
    await sim.dragTrace(pad, loose);
    assert.strictEqual(traces(site).length, 1, 'trace to start');

    site.deleteObjects([comp.shape]);
    assert.strictEqual(traces(site).length, 0, 'trace cascade-deleted with the component');
    assert.strictEqual(components(site).length, 0, 'component gone');
    assert.strictEqual(pins(site).length, 1, 'loose pin survives');

    site.commandStack.undo();
    assert.strictEqual(components(site).length, 1, 'component restored');
    assert.strictEqual(traces(site).length, 1, 'trace restored');
  });

QUnit.testWithAwait('cutting a component cascade-removes its wire (wire not on clipboard)',
  async assert => {
    const site = getSite();
    site.clipboard._payload = null;
    const comp = await addComponent(site, 6 * sim.GRID, 6 * sim.GRID);
    const pad = comp.shape.getObjects().find(o => o.data?.kind === 'pin');
    const padC = site.bondRegistry.worldCenterOfPin(pad);
    await sim.keyPress('p');
    await sim.gridClick(padC.x + 8 * sim.GRID, padC.y);
    await sim.setTool('select');
    const loose = pins(site).find(p => p.data.id !== pad.data.id);
    await sim.dragTrace(pad, loose);

    site.fabric.setActiveObject(comp.shape);
    site.clipboard.cutSelection();

    assert.strictEqual(components(site).length, 0, 'component cut away');
    assert.strictEqual(traces(site).length, 0, 'its wire cascaded away');
    assert.strictEqual(pins(site).length, 1, 'loose pin remains');
  });

QUnit.testWithAwait('convert-to-component cascade-deletes internal traces; undo restores',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site);
    await sim.dragTrace(pinA, pinB);
    assert.strictEqual(traces(site).length, 1, 'one internal trace');

    const { convertSelectionToComponent } = await import('../mjs/ConvertToComponent.mjs');
    await convertSelectionToComponent(site, [pinA, pinB],
      { name: 'Test Part', category: 'custom', rotationSnap: 90 });

    assert.strictEqual(traces(site).length, 0, 'internal trace removed by convert');
    assert.strictEqual(components(site).length, 1, 'one component created');
    assert.strictEqual(pins(site).length, 0, 'loose pins absorbed into the component');

    site.commandStack.undo();
    assert.strictEqual(components(site).length, 0, 'component removed on undo');
    assert.strictEqual(pins(site).length, 2, 'original pins back');
    assert.strictEqual(traces(site).length, 1, 'internal trace restored');
  });

// ---- Step 7.5: manual path editing (segment handles) ----

// Pure-logic coverage of the path-edit helpers (ported from the old trace
// suite). These run on plain vertex arrays — no editor interaction.
QUnit.module('traceEditMath');

const G = sim.GRID;
const xy = (v) => [v.x, v.y];
const flat = (vs) => vs.flatMap(xy);

QUnit.test('mid-drag of a single segment inserts a U (2 -> 4 vertices)', assert => {
  const before = [{ x: 0, y: 0 }, { x: 5 * G, y: 0 }];
  const after = cleanupVertices(applyMidDrag(before, 0, 2 * G, 'y'));
  assert.strictEqual(after.length, 4, 'four vertices form a U');
  QUnit.almostEqual(assert, flat(after),
    [0, 0, 0, 2 * G, 5 * G, 2 * G, 5 * G, 0], 'U corners at the dragged offset');
});

QUnit.test('mid-drag the first leg of an L inserts a corner, shifts the bend', assert => {
  // L: V0=(0,0) V1=(3G,0) V2=(3G,2G). Drag the horizontal leg up 2 cells.
  const before = [{ x: 0, y: 0 }, { x: 3 * G, y: 0 }, { x: 3 * G, y: 2 * G }];
  const after = cleanupVertices(applyMidDrag(before, 0, -2 * G, 'y'));
  assert.strictEqual(after.length, 4, 'corner inserted on the free-endpoint side');
  QUnit.almostEqual(assert, xy(after[0]), [0, 0], 'V0 (free) unchanged');
  QUnit.almostEqual(assert, xy(after[1]), [0, -2 * G], 'new corner on V0 column at shifted y');
  QUnit.almostEqual(assert, xy(after[2]), [3 * G, -2 * G], 'interior bend shifted; vertical leg absorbs');
  QUnit.almostEqual(assert, xy(after[3]), [3 * G, 2 * G], 'V2 (free) unchanged');
});

QUnit.test('mid-drag back to the original collapses the U (cleanup is load-bearing)', assert => {
  const before = [{ x: 0, y: 0 }, { x: 5 * G, y: 0 }];
  const u = cleanupVertices(applyMidDrag(before, 0, 3 * G, 'y'));
  assert.strictEqual(u.length, 4, 'U committed');
  const back = cleanupVertices(applyMidDrag(u, 1, -3 * G, 'y'));
  assert.strictEqual(back.length, 2, 'collapsed back to one segment');
  QUnit.almostEqual(assert, flat(back), [0, 0, 5 * G, 0], 'original geometry restored');
});

QUnit.test('mid-drag of an interior segment keeps the vertex count', assert => {
  const u = cleanupVertices(applyMidDrag([{ x: 0, y: 0 }, { x: 5 * G, y: 0 }], 0, 3 * G, 'y'));
  const shifted = cleanupVertices(applyMidDrag(u, 1, 1 * G, 'y'));
  assert.strictEqual(shifted.length, 4, 'no inserts when both segment ends are interior');
});

QUnit.test('quarter-drag inserts a localized U-jog (3 new vertices)', assert => {
  const before = [{ x: 0, y: 0 }, { x: 8 * G, y: 0 }];
  const after = cleanupVertices(applyQuarterDrag(before, 0, 0.25, 2 * G, 'y', getSite()));
  assert.ok(after.length >= 5, 'jog added vertices');
  // The jog lifts to the dragged offset somewhere along the run.
  assert.ok(after.some(v => Math.abs(v.y - 2 * G) < 1e-6), 'a jog vertex sits at the dragged offset');
  assert.ok(after.every((v, i) => i === 0 || v.x !== after[i - 1].x || v.y !== after[i - 1].y),
    'no zero-length steps');
});

// Integration: editing a live trace and surviving a pin move.
QUnit.module('traceEditLive', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('dragging a segment mid-handle bends the wire (edited + undoable)',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site, [2 * G, 4 * G], [8 * G, 4 * G]); // straight
    await sim.dragTrace(pinA, pinB);
    const traceShape = traces(site)[0];
    const trace = { entity: traceShape.entity };
    assert.strictEqual(traceShape.entity.data.vertices.length, 2, 'starts straight');
    assert.notOk(traceShape.entity.data.edited, 'not edited yet');

    site.fabric.setActiveObject(traceShape);
    site.fabric.requestRenderAll();
    await sim.tick();

    const v = trace.entity.data.vertices;
    const midX = (v[0].x + v[1].x) / 2, midY = v[0].y;
    await sim.gridDrag(midX, midY, midX, midY + 2 * G);

    assert.ok(trace.entity.data.vertices.length >= 4, 'wire bent into a U');
    assert.ok(trace.entity.data.edited, 'trace marked edited');

    site.commandStack.undo();
    assert.strictEqual(trace.entity.data.vertices.length, 2, 'undo restores the straight wire');
  });

QUnit.testWithAwait('after editing, moving a pin keeps the interior bend, follows the endpoint',
  async assert => {
    const site = getSite();
    const [pinA, pinB] = await twoPins(site, [2 * G, 4 * G], [8 * G, 4 * G]);
    await sim.dragTrace(pinA, pinB);
    const trace = traces(site)[0].entity;

    // Bend it into a U via the entity API (rendered interior -> waypoints).
    const bent = cleanupVertices(applyMidDrag(trace.data.vertices, 0, 3 * G, 'y'));
    trace.setWaypoints(bent.slice(1, -1), true);
    const waypointsBefore = trace.data.waypoints.map(xy);
    assert.ok(waypointsBefore.length >= 2, 'has interior bend waypoints');

    // Move pin A; the touching end re-routes, the user's bends stay put.
    pinA.set({ left: pinA.left, top: pinA.top - 2 * G }); pinA.setCoords();
    site.bondRegistry.refollow([pinA]);

    const ca = site.bondRegistry.worldCenterOfPin(pinA);
    QUnit.almostEqual(assert, [trace.data.vertices[0].x, trace.data.vertices[0].y],
      [ca.x, ca.y], 'endpoint followed the moved pin');
    const waypointsAfter = trace.data.waypoints.map(xy);
    assert.deepEqual(waypointsAfter.map(p => p.join(',')), waypointsBefore.map(p => p.join(',')),
      'user waypoints unchanged by the follow');
    // And every waypoint still lies on the rendered wire.
    const rendered = trace.data.vertices.map(v => `${v.x},${v.y}`);
    for (const w of waypointsAfter) {
      assert.ok(rendered.includes(w.join(',')), `waypoint ${w} still on the wire`);
    }
  });
