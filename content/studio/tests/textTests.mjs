// text.mjs: the checks a string from a file goes through before it reaches
// a sink that isn't plain text (research/studio/SECURITY.md "User content").

import { safeIconName, isIconName, isImageDataUrl, FALLBACK_ICON } from '../mjs/text.mjs';

QUnit.module('text');

QUnit.test('an icon name is lowercase letters, digits and underscores', assert => {
  assert.strictEqual(safeIconName('horizontal_rule'), 'horizontal_rule');
  assert.strictEqual(safeIconName('rotate_90_degrees_cw'), 'rotate_90_degrees_cw');
});

QUnit.test('anything else becomes the fallback icon', assert => {
  for (const bad of ['../../gh/someone/repo/evil', 'a/b', 'a.b', 'A', 'x y', '', null, undefined, 7, {},
    'x'.repeat(65), '"><img src=x>']) {
    assert.strictEqual(safeIconName(bad), FALLBACK_ICON, String(bad).slice(0, 30));
  }
});

QUnit.test('an icon set only fetches a name with no dot or slash', assert => {
  assert.true(isIconName('discord'));
  assert.true(isIconName('arrow-left'));
  assert.true(isIconName('content_cut'));
  assert.false(isIconName('../evil'));
  assert.false(isIconName('a.svg'));
  assert.false(isIconName('https://example.com/x'));
  assert.false(isIconName(null));
});

QUnit.test('an image address must be an embedded image', assert => {
  assert.true(isImageDataUrl('data:image/png;base64,AAAA'));
  assert.true(isImageDataUrl('data:image/svg+xml;base64,AAAA'));
  assert.true(isImageDataUrl('data:image/svg+xml,%3Csvg%3E'));
  assert.false(isImageDataUrl('https://example.com/a.png'));
  assert.false(isImageDataUrl('//example.com/a.png'));
  assert.false(isImageDataUrl('a.png'));
  assert.false(isImageDataUrl('data:text/html,<script>'));
  assert.false(isImageDataUrl('javascript:alert(1)'));
  assert.false(isImageDataUrl(undefined));
});
