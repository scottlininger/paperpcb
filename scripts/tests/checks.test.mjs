/**
 * @fileoverview Tests for scripts/checks.mjs: paths to URLs, the nav check
 *     and the link check.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { urlFor, outFor, checkNav, servesFile, brokenLinks, besidePage } from '../checks.mjs';

test('content paths become clean URLs', () => {
  assert.equal(urlFor('index.ejs'), '/');
  assert.equal(urlFor('docs/index.md'), '/docs');
  assert.equal(urlFor('docs/guides/effects.md'), '/docs/guides/effects');
  assert.equal(urlFor('demo/widget/index.html'), '/demo/widget');
  assert.equal(urlFor('404.md'), '/404');
});

test('pages are written as .html', () => {
  assert.equal(outFor('docs/guides/effects.md'), 'docs/guides/effects.html');
  assert.equal(outFor('index.ejs'), 'index.html');
});

test("a folder's index page is written beside the folder", () => {
  assert.equal(outFor('docs/index.md'), 'docs.html');
  assert.equal(outFor('docs/machines/index.md'), 'docs/machines.html');
  assert.equal(outFor('demo/widget/index.html'), 'demo/widget.html');
});

const NAV = {
  chapters: [
    { label: 'A', links: [{ label: 'Home', path: '/docs' }, { label: 'One', path: '/docs/one' }] },
  ],
};

test('the nav check passes when nav and pages agree', () => {
  assert.deepEqual(checkNav(NAV, ['/docs', '/docs/one']), []);
});

test('the nav check catches a page with no link, a link with no page, and repeats', () => {
  const problems = checkNav(
    { chapters: [...NAV.chapters, { label: 'B', links: [{ label: 'Again', path: '/docs/one' }] }] },
    ['/docs', '/docs/two'],
  );
  assert.equal(problems.length, 4);
  assert.match(problems.join('\n'), /lists \/docs\/one twice/);
  assert.match(problems.join('\n'), /"One" to \/docs\/one, but there's no page there/);
  assert.match(problems.join('\n'), /\/docs\/two has no link in nav.mjs/);
});

const FILES = new Set(['index.html', 'docs/index.html', 'docs/one.html', 'img/a.svg', 'tools/x/index.html', 'tools/x/app.mjs']);

test('URLs are served the way Firebase serves them', () => {
  assert.ok(servesFile('/', FILES));
  assert.ok(servesFile('/docs', FILES));
  assert.ok(servesFile('/docs/', FILES));
  assert.ok(servesFile('/docs/one', FILES));
  assert.ok(servesFile('/img/a.svg', FILES));
  assert.ok(!servesFile('/docs/two', FILES));
  assert.ok(!servesFile('/img/b.svg', FILES));
});

test('broken links and images are found; other sites and anchors are skipped', () => {
  const html = `<a href="/docs/one#x">ok</a> <img src="/img/a.svg"> <a href="#top">top</a>
    <a href="https://example.com/nope">away</a> <a href="mailto:a@b.c">mail</a>
    <a href="/docs/two">bad</a> <img src="/img/b.svg">`;
  assert.deepEqual(brokenLinks(html, '/docs', FILES), ['/docs/two', '/img/b.svg']);
});

test('relative links resolve as the browser would, without a trailing slash', () => {
  // /tools/x is served without a slash, so "app.mjs" means /tools/app.mjs.
  assert.deepEqual(brokenLinks('<script src="app.mjs"></script>', '/tools/x', FILES), ['app.mjs']);
  assert.deepEqual(brokenLinks('<a href="one">one</a>', '/docs/one', FILES), []);
});

test('an app page\'s own files are made absolute', () => {
  assert.equal(besidePage('tools/x/index.html', 'app.mjs'), '/tools/x/app.mjs');
  assert.equal(besidePage('tools/x/index.html', '/css/y.css'), '/css/y.css');
  assert.equal(besidePage('tools/x/index.html', 'https://cdn.example/z.js'), 'https://cdn.example/z.js');
});
