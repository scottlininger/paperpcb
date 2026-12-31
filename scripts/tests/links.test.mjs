/**
 * @fileoverview Tests for scripts/links.mjs: opening off-site links in a
 *     new tab.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openOffsiteLinksInNewTab } from '../links.mjs';

const ORIGIN = 'https://paperpcb.org';

test('an off-site link opens in a new tab', () => {
  assert.equal(openOffsiteLinksInNewTab('<a href="https://example.com">x</a>', ORIGIN),
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>');
});

test('links on the site, relative links and anchors are left alone', () => {
  for (const html of ['<a href="/docs/">x</a>', '<a href="#top">x</a>',
                      '<a href="https://paperpcb.org/docs/">x</a>', '<a href="mailto:a@b.c">x</a>']) {
    assert.equal(openOffsiteLinksInNewTab(html, ORIGIN), html);
  }
});

test('a link that already has a target or rel keeps it', () => {
  const html = '<a href="https://github.com" target="_self">x</a>';
  assert.equal(openOffsiteLinksInNewTab(html, ORIGIN), html);
  assert.equal(openOffsiteLinksInNewTab('<a rel="me" href="https://github.com">x</a>', ORIGIN),
      '<a rel="me" href="https://github.com" target="_blank">x</a>');
});
