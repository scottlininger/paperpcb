// Layering foundation (Step 1 of the smart-traces rework). Verifies the
// pure layer-rank helpers and that EditorSite keeps the canvas stack sorted
// so traces always render above base-layer content, regardless of the order
// objects are added in.

import { getSite, resetSite } from './host.mjs';
import { layerRank, layerOf, LAYER_ORDER } from '../mjs/layers.mjs';

QUnit.module('layers', {
  beforeEach() { resetSite(); },
});

// Make a plain Fabric rect tagged with a given render layer. Plain shapes
// are enough to exercise the layer mechanism, which is kind-agnostic.
function tagged(site, layer) {
  const r = new site.Fabric.Rect({ left: 0, top: 0, width: 4, height: 4 });
  r.data = layer ? { kind: 'test', layer } : { kind: 'test' };
  return r;
}

QUnit.test('layerRank orders components below trace layers', assert => {
  assert.deepEqual(LAYER_ORDER, ['components', 'backTraces', 'frontTraces'],
    'documented layer order');
  assert.ok(layerRank({ data: { layer: 'components' } }) <
            layerRank({ data: { layer: 'backTraces' } }),
    'components rank below backTraces');
  assert.ok(layerRank({ data: { layer: 'backTraces' } }) <
            layerRank({ data: { layer: 'frontTraces' } }),
    'backTraces rank below frontTraces');
});

QUnit.test('untagged or unknown-layer objects fall to the base layer', assert => {
  assert.strictEqual(layerOf({ data: {} }), 'components', 'no layer -> components');
  assert.strictEqual(layerOf({}), 'components', 'no data -> components');
  assert.strictEqual(layerRank({ data: { layer: 'nonsense' } }), 0,
    'unknown layer sinks to base rank');
});

QUnit.testWithAwait('a base object added AFTER a trace still renders below it',
  async assert => {
    const site = getSite();
    site.fabric.add(tagged(site, 'backTraces'));   // trace-layer first
    site.fabric.add(tagged(site, null));           // then a base object
    const objs = site.fabric.getObjects();
    assert.strictEqual(objs.length, 2, 'two objects');
    assert.strictEqual(objs.at(-1).data.layer, 'backTraces',
      'trace is topmost (last in stack) even though added first');
    assert.strictEqual(layerOf(objs[0]), 'components',
      'base object sits underneath');
  });

QUnit.testWithAwait('restack is stable within a layer (insertion order kept)',
  async assert => {
    const site = getSite();
    const a = tagged(site, null); a.data.tag = 'a';
    const b = tagged(site, null); b.data.tag = 'b';
    const t = tagged(site, 'backTraces'); t.data.tag = 't';
    site.fabric.add(a);
    site.fabric.add(b);
    site.fabric.add(t);
    const order = site.fabric.getObjects().map(o => o.data.tag);
    assert.deepEqual(order, ['a', 'b', 't'],
      'base objects keep a-before-b; trace on top');
  });

QUnit.testWithAwait('restackByLayer is idempotent when already ordered',
  async assert => {
    const site = getSite();
    site.fabric.add(tagged(site, null));
    site.fabric.add(tagged(site, 'backTraces'));
    const before = site.fabric.getObjects().slice();
    site.restackByLayer();
    const after = site.fabric.getObjects();
    assert.deepEqual(after, before, 'no reordering on an already-sorted stack');
  });
