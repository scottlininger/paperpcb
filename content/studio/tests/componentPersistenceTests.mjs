// Phase 3: master-file round-trip. serializeDocument() -> clear ->
// loadDocument() must rebuild every object self-contained (no library
// access), re-binding the Component AND its grouped child entities, with
// params/geometry preserved. Also covers a mixed doc (component + raster
// image) and the format guard.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

async function pasteImage(site, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').fillRect(0, 0, w, h);
  const blob = await (await fetch(cv.toDataURL('image/png'))).blob();
  const before = site.fabric.getObjects().length;
  site.clipboard._pasteImageBlob(blob);
  await sim.waitFor(() => site.fabric.getObjects().length === before + 1,
    { timeout: 2000 });
}

QUnit.module('componentPersistence', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('component + raster doc round-trips self-contained', async assert => {
  const site = getSite();

  const res = await site.componentLibrary.instantiate('res-0603', { value: '4k7' });
  site.fabric.add(res.shape);
  const post = await site.componentLibrary.instantiate('screw-post', { outerDiameter: 9 });
  site.fabric.add(post.shape);
  await pasteImage(site, 48, 24);

  const doc = site.serializeDocument();
  assert.strictEqual(doc.format, 'paperpcb', 'doc carries the format tag');
  assert.strictEqual(doc.objects.length, 3, 'three objects serialized');
  // Serialized form must be fully self-contained (no bare library src).
  const json = JSON.stringify(doc);
  assert.ok(json.includes('data:image'),
    'assets are embedded as data URLs in the serialized doc');

  site.fabric.clear();
  assert.strictEqual(site.fabric.getObjects().length, 0, 'canvas cleared');

  await site.loadDocument(JSON.parse(json));

  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 3, 'three objects restored');

  const comps = objs.filter(o => o.data?.kind === 'component');
  assert.strictEqual(comps.length, 2, 'both components restored');
  for (const g of comps) {
    assert.strictEqual(g.entity?.constructor?.kind, 'component',
      'component re-bound to a Component entity');
    const pins = g.getObjects().filter(o => o.data?.kind === 'pin');
    assert.ok(pins.length >= 1, 'child pins present');
    assert.strictEqual(pins[0].entity?.constructor?.kind, 'pin',
      'child pin re-bound via registry recursion');
  }

  const resR = comps.find(g => g.data.libraryId === 'res-0603');
  assert.strictEqual(resR.data.params.value, '4k7', 'text param preserved');
  const label = resR.getObjects().find(o => o.data?.kind === 'text');
  assert.strictEqual(label.text, '4k7', 'interpolated label preserved');

  const postR = comps.find(g => g.data.libraryId === 'screw-post');
  assert.strictEqual(postR.data.params.outerDiameter, 9,
    'builder length param preserved');
  QUnit.almostEqual(assert, postR.width * postR.scaleX, 9,
    'builder geometry rebuilt at the saved size', { tolerance: 0.5 });

  assert.ok(objs.some(o => o.data?.kind === 'raster-image'),
    'raster image restored too');
});

QUnit.testWithAwait('loaded document starts a clean history', async assert => {
  const site = getSite();
  const c = await site.componentLibrary.instantiate('res-0603');
  site.fabric.add(c.shape);
  const doc = site.serializeDocument();

  await site.loadDocument(doc);
  assert.false(site.commandStack.canUndo(), 'no undo after open');
  assert.false(site.commandStack.canRedo(), 'no redo after open');
});

QUnit.testWithAwait('non-PaperPCB JSON is rejected', async assert => {
  const site = getSite();
  try {
    await site.loadDocument({ hello: 'world' });
    assert.true(false, 'should have thrown');
  } catch (err) {
    assert.ok(/PaperPCB document/.test(err.message), 'rejects foreign JSON');
  }
});
