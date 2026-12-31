/**
 * @fileoverview Tests for scripts/markdown.mjs: front matter, sections,
 *     anchors, "Jump to", and highlighting.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontMatter, hasFrontMatter, renderMarkdown, slugify, highlight } from '../markdown.mjs';

test('front matter is read and removed', () => {
  const { data, body } = parseFrontMatter('---\ntitle: Hi\ndraft: true\n---\nHello');
  assert.deepEqual(data, { title: 'Hi', draft: true });
  assert.equal(body, 'Hello');
});

test('a file without front matter is all body', () => {
  assert.deepEqual(parseFrontMatter('<p>Hi</p>'), { data: {}, body: '<p>Hi</p>' });
  assert.equal(hasFrontMatter('<p>Hi</p>'), false);
  assert.equal(hasFrontMatter('---\na: 1\n---\n'), true);
});

test('each h2 starts a section, and the intro gets its own', () => {
  const { html } = renderMarkdown('Intro.\n\n## One\n\nA.\n\n## Two\n\nB.');
  assert.equal(html.match(/<section>/g).length, 3);
  assert.match(html, /^<section>\n<p>Intro.<\/p>/);
});

test('no empty section when the page starts with an h2', () => {
  const { html } = renderMarkdown('## One\n\nA.');
  assert.equal(html.match(/<section>/g).length, 1);
});

test('h2s get a # anchor and a "Jump to" entry, numbers dropped', () => {
  const { html, toc } = renderMarkdown('## 1. Design it\n\nText.');
  assert.match(html, /<h2>1. Design it<a href="#id-1-design-it" id="id-1-design-it" class="secondary" tabindex="-1">#<\/a><\/h2>/);
  assert.deepEqual(toc, [{ id: 'id-1-design-it', label: 'Design it' }]);
});

test('repeated headings get unique ids', () => {
  const { toc } = renderMarkdown('## Setup\n\n## Setup\n\n## Setup');
  assert.deepEqual(toc.map((t) => t.id), ['setup', 'setup-2', 'setup-3']);
});

test('h3s are left plain', () => {
  const { html, toc } = renderMarkdown('### Small\n');
  assert.match(html, /<h3>Small<\/h3>/);
  assert.equal(toc.length, 0);
});

test('reference-style links work across sections', () => {
  const { html } = renderMarkdown('## A\n\nSee [the docs][d].\n\n## B\n\n[d]: /docs');
  assert.match(html, /<a href="\/docs">the docs<\/a>/);
});

test('code is highlighted at build time, and unknown languages escaped', () => {
  const { html } = renderMarkdown('```js\nconst a = 1;\n```');
  assert.match(html, /<pre><code class="hljs language-js"><span class="hljs-keyword">const<\/span>/);
  assert.equal(highlight('<b>', 'nope'), '&lt;b&gt;');
  assert.equal(highlight('<b>'), '&lt;b&gt;');
});

test('slugify makes safe, readable ids', () => {
  assert.equal(slugify('Zones & Tags!'), 'zones-tags');
  assert.equal(slugify('Café au lait'), 'cafe-au-lait');
  assert.equal(slugify('3D prints'), 'id-3d-prints');
  assert.equal(slugify('!!!'), 'id');
});
