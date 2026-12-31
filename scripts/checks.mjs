/**
 * @fileoverview Paths and URLs, and the checks that fail the build: the nav
 *     and the docs pages must agree, and every link and image must lead to a
 *     file that's there.
 */
import { posix } from 'node:path';

const PAGE = /\.(md|ejs|html)$/;

/**
 * The URL a page in content/ is served at. Firebase's cleanUrls drops the
 * .html, and a folder's index page is written beside the folder (outFor),
 * so it has no slash after it.
 * @param {string} rel The page's path in content/, with forward slashes,
 *     like "docs/materials/vinyl.md" or "studio/index.html".
 * @return {string} Like "/docs/materials/vinyl" or "/studio".
 */
export function urlFor(rel) {
  const path = '/' + rel.replace(PAGE, '');
  if (path === '/index') return '/';
  return path.replace(/\/index$/, '');
}

/**
 * Where a page in content/ is written in www/. A folder's index page is
 * written beside the folder, not in it ("docs/index.md" as "docs.html"), so
 * Firebase serves it at "/docs" with no slash. Folders the build copies as
 * they are keep their own index.html, and Firebase serves those with the
 * slash ("/tools/PcbMaker/"), which their relative links need.
 * @param {string} rel Like "docs/materials/vinyl.md" or "docs/index.md".
 * @return {string} Like "docs/materials/vinyl.html" or "docs.html".
 */
export function outFor(rel) {
  const out = rel.replace(PAGE, '.html');
  return out === 'index.html' ? out : out.replace(/\/index\.html$/, '.html');
}

/**
 * Checks nav.mjs against the docs pages.
 * @param {!Object} nav The nav, as nav.mjs exports it.
 * @param {!Array<string>} docsUrls The URLs of every page under /docs.
 * @return {!Array<string>} One message per problem; empty when they agree.
 */
export function checkNav(nav, docsUrls) {
  const problems = [];
  const pages = new Set(docsUrls);
  const linked = new Set();
  for (const chapter of nav.chapters) {
    for (const link of chapter.links) {
      if (linked.has(link.path)) {
        problems.push(`nav.mjs lists ${link.path} twice.`);
      }
      linked.add(link.path);
      if (!pages.has(link.path)) {
        problems.push(`nav.mjs links "${link.label}" to ${link.path}, but there's no page there.`);
      }
    }
  }
  for (const url of docsUrls) {
    if (!linked.has(url)) {
      problems.push(`${url} has no link in nav.mjs.`);
    }
  }
  return problems;
}

/**
 * Whether a URL path leads to a file in the output, as Firebase serves it.
 * @param {string} path A URL path with no query or hash, like "/docs" or
 *     "/img/logo.svg".
 * @param {!Set<string>} files Every file in www/, like "docs/index.html".
 * @return {boolean}
 */
export function servesFile(path, files) {
  let rel = decodeURIComponent(path).replace(/^\/+/, '');
  if (rel === '' ) return files.has('index.html');
  rel = rel.replace(/\/+$/, '');
  return files.has(rel) || files.has(rel + '.html') || files.has(rel + '/index.html');
}

/**
 * Finds the links and images on a page that lead nowhere. Absolute paths
 * ("/docs/…") and relative ones are both checked, relative ones the way the
 * browser resolves them against the page's URL. Other sites, mailto: and
 * plain "#…" links are skipped.
 * @param {string} html The page.
 * @param {string} pageUrl Where the page is served, like "/docs/materials/vinyl".
 * @param {!Set<string>} files Every file in www/.
 * @return {!Array<string>} Each broken href or src, as written.
 */
export function brokenLinks(html, pageUrl, files) {
  const broken = [];
  const refs = html.matchAll(/\s(?:href|src)="([^"]*)"/gi);
  for (const [, ref] of refs) {
    if (!ref || ref.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//')) {
      continue;
    }
    const path = new URL(ref, 'https://example.org' + pageUrl).pathname;
    if (!servesFile(path, files)) broken.push(ref);
  }
  return broken;
}

/**
 * Joins a page's URL and a name beside it, for an app page's own styles and
 * scripts. The page is served without a trailing slash, so a bare
 * "app.css" would resolve against its parent folder.
 * @param {string} rel The page's path in content/.
 * @param {string} name Like "app.css"; left alone if it's already absolute.
 * @return {string} Like "/demo/app.css".
 */
export function besidePage(rel, name) {
  if (name.startsWith('/') || /^[a-z]+:/i.test(name)) return name;
  return '/' + posix.join(posix.dirname(rel), name);
}
