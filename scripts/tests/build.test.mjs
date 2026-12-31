/**
 * @fileoverview Tests for scripts/build.mjs: which files in content/ are
 *     pages.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPage } from '../build.mjs';

const FRONT_MATTER = '---\ntitle: A page\n---\n<p>Hello</p>';

test('Markdown and EJS files are pages', () => {
  assert.equal(isPage('docs/index.md', ''), true);
  assert.equal(isPage('index.ejs', ''), true);
});

test('an .html is a page only when it starts with front matter', () => {
  assert.equal(isPage('demo/index.html', FRONT_MATTER), true);
  assert.equal(isPage('studio/index.html', '<!DOCTYPE html>'), false);
});

test('other files are copied, not rendered', () => {
  assert.equal(isPage('css/site.css', ''), false);
  assert.equal(isPage('img/logo.svg', ''), false);
});

test('nothing in tools/ is a page, whatever it is', () => {
  assert.equal(isPage('tools/README.md', '# tools'), false);
  assert.equal(isPage('tools/PcbMaker/index.html', FRONT_MATTER), false);
  assert.equal(isPage('tools/demo/page.ejs', ''), false);
});

test('nothing in studio/ is a page, whatever it is', () => {
  assert.equal(isPage('studio/index.html', FRONT_MATTER), false);
  assert.equal(isPage('studio/components/README.md', '# parts'), false);
});

test('a folder that only starts with "tools" is not raw', () => {
  assert.equal(isPage('toolshed/index.md', ''), true);
});
