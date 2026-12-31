// documentcheck.mjs: what an opened file or a pasted payload may contain
// (research/studio/SECURITY.md "Opened files"). Pure-data tests, then the
// editor refusing a bad file without losing the open board.

import { checkObjects, DocumentError, MAX_DEPTH, MAX_OBJECTS } from '../mjs/documentcheck.mjs';
import { getSite, resetSite } from './host.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const rect = (extra = {}) => ({ type: 'Rect', left: 1, top: 2, width: 3, height: 4, fill: '#fff', ...extra });

function refused(assert, objects, why) {
  assert.throws(() => checkObjects(objects), e => e instanceof DocumentError, why);
}

QUnit.module('documentCheck');

QUnit.test('what the editor writes is accepted', assert => {
  const objects = [
    rect(),
    { type: 'Circle', radius: 0.65, data: { kind: 'pin', id: 'a', diameter: 1.3 } },
    { type: 'IText', text: 'R1', fontSize: 2, data: { kind: 'text' } },
    { type: 'Polyline', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], data: { kind: 'trace' } },
    { type: 'Image', src: PNG, filters: [], data: { kind: 'raster-image', dpi: 300 } },
    { type: 'Group', objects: [rect(), { type: 'image', src: PNG }],
      data: { kind: 'component', def: { name: 'R', image: { embed: PNG, w: 1, h: 1 } } } },
  ];
  assert.strictEqual(checkObjects(objects), objects, 'returns the same list');
});

QUnit.test('the list itself must be a list of objects', assert => {
  refused(assert, null, 'null');
  refused(assert, {}, 'an object');
  refused(assert, [null], 'a null entry');
  refused(assert, ['rect'], 'a string entry');
});

QUnit.test('a type or kind the editor does not make is refused', assert => {
  refused(assert, [{ type: 'Path', path: [] }], 'a path');
  refused(assert, [{ left: 1 }], 'no type');
  refused(assert, [rect({ data: { kind: 'script' } })], 'an unknown kind');
  refused(assert, [rect({ data: 'pin' })], 'data that is not an object');
});

QUnit.test('numbers must be finite and of a sensible size', assert => {
  refused(assert, [rect({ left: '10' })], 'a string');
  refused(assert, [rect({ width: Infinity })], 'infinity');
  refused(assert, [rect({ angle: NaN })], 'not a number');
  refused(assert, [rect({ scaleX: 1e9 })], 'far too large');
  refused(assert, [{ type: 'Polyline', points: [{ x: 0, y: 'a' }] }], 'a point');
});

QUnit.test('a colour must be a plain string', assert => {
  refused(assert, [rect({ fill: { source: 'https://example.com/a.png', repeat: 'repeat' } })], 'a pattern');
  refused(assert, [rect({ stroke: 'x'.repeat(200) })], 'far too long');
  assert.ok(checkObjects([rect({ fill: null, stroke: 'rgba(0,0,0,0.5)' })]), 'null and rgba are fine');
});

QUnit.test('an image must be embedded', assert => {
  refused(assert, [{ type: 'Image', src: 'https://example.com/a.png' }], 'a remote image');
  refused(assert, [{ type: 'Image' }], 'no address');
  refused(assert, [{ type: 'Image', src: PNG, filters: [{ type: 'Blur' }] }], 'filters');
  refused(assert, [rect({ clipPath: rect() })], 'a clip path');
  refused(assert, [{ type: 'Group', objects: [{ type: 'Image', src: 'http://x/y.png' }] }], 'inside a group');
});

QUnit.test("a part's image must be embedded, and its path is dropped", assert => {
  const part = (image) => ({ type: 'Group', objects: [],
    data: { kind: 'component', def: { name: 'R', _baseURL: 'https://example.com/', image } } });
  refused(assert, [part({ src: 'https://example.com/a.png', w: 1, h: 1 })], 'a path and nothing embedded');
  refused(assert, [part({ embed: 'https://example.com/a.png' })], 'a remote address as the embed');

  const ok = part({ embed: PNG, src: '../assets/a.png', w: 1, h: 1 });
  checkObjects([ok]);
  assert.strictEqual(ok.data.def.image.src, undefined, 'the path is gone');
  assert.strictEqual(ok.data.def._baseURL, undefined, 'the base address is gone');
  assert.strictEqual(ok.data.def.image.embed, PNG, 'the embedded image stays');
});

QUnit.test('too deep or too many is refused', assert => {
  let deep = rect();
  for (let i = 0; i <= MAX_DEPTH; i++) deep = { type: 'Group', objects: [deep] };
  refused(assert, [deep], 'nested past the limit');

  const many = Array.from({ length: MAX_OBJECTS + 1 }, () => rect());
  refused(assert, many, 'one past the limit');
});

QUnit.module('documentCheck in the editor', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('a refused file leaves the open board as it was', async assert => {
  const site = getSite();
  site.fabric.add(new site.Fabric.Rect({ left: 0, top: 0, width: 5, height: 5 }));

  let threw = false;
  try {
    await site.loadDocument({ format: 'paperpcb', version: 2, unit: 'mm',
      objects: [{ type: 'Image', src: 'https://example.com/a.png' }] });
  } catch { threw = true; }

  assert.true(threw, 'the load is refused');
  assert.strictEqual(site.fabric.getObjects().length, 1, 'the rectangle is still there');
});

QUnit.testWithAwait('what the editor saves, it opens', async assert => {
  const site = getSite();
  const part = await site.componentLibrary.instantiate('res-0603', {});
  site.fabric.add(part.shape);
  site.fabric.add(new site.Fabric.Rect({ left: 10, top: 10, width: 5, height: 5 }));

  const doc = JSON.parse(JSON.stringify(site.serializeDocument()));
  const loaded = await site.loadDocument(doc);
  assert.strictEqual(loaded.length, 2, 'both objects come back');
});
