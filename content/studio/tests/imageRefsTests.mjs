// imagerefs.mjs: an image embedded in an object becomes a reference by the
// hash of its bytes, and back (research/studio/DATA.md "Images").

import { blobToDataUrl, dataUrlToBlob, embedsToRefs, hashBlob, hashOfRef, imageRef, imageSlots, refsToEmbeds } from '../mjs/imagerefs.mjs';

export const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const HASH = 'f'.repeat(64);

QUnit.module('imagerefs');

QUnit.test('a reference names a hash, and nothing else is one', assert => {
  assert.strictEqual(hashOfRef(imageRef(HASH)), HASH);
  assert.strictEqual(hashOfRef('pcb-image:nope'), null);
  assert.strictEqual(hashOfRef('pcb-image:../' + 'a'.repeat(61)), null);
  assert.strictEqual(hashOfRef(PIXEL), null);
  assert.strictEqual(hashOfRef(undefined), null);
});

QUnit.test('images are found under src and embed, at any depth', assert => {
  const json = {
    type: 'group',
    objects: [{ type: 'image', src: PIXEL, width: 1, height: 1 }, { type: 'rect', fill: PIXEL }],
    data: { kind: 'component', def: { image: { embed: imageRef(HASH) }, note: PIXEL } },
  };
  const slots = imageSlots(json);
  assert.deepEqual(slots.map(s => s.key), ['src', 'embed']);
  assert.strictEqual(slots[0].holder, json.objects[0], 'with the object the image is in');
});

QUnit.testWithAwait('an embedded image becomes its reference, and comes back', async assert => {
  const json = { type: 'image', src: PIXEL, text: 'src' };
  await embedsToRefs(json, async (dataUrl) => { assert.strictEqual(dataUrl, PIXEL); return HASH; });
  assert.strictEqual(json.src, imageRef(HASH));
  assert.strictEqual(json.text, 'src', 'other strings are left alone');

  await refsToEmbeds(json, async (hash, holder) => { assert.strictEqual(hash, HASH); assert.strictEqual(holder, json); return PIXEL; });
  assert.strictEqual(json.src, PIXEL);
});

QUnit.testWithAwait('the hash is of the bytes, not of the address', async assert => {
  const blob = await dataUrlToBlob(PIXEL);
  assert.strictEqual(blob.type, 'image/png');
  const hash = await hashBlob(blob);
  assert.true(/^[0-9a-f]{64}$/.test(hash), hash);
  assert.strictEqual(await hashBlob(await dataUrlToBlob(await blobToDataUrl(blob))), hash, 'the same bytes, the same hash');
  const other = await hashBlob(new Blob(['other'], { type: 'image/png' }));
  assert.notStrictEqual(other, hash);
});
