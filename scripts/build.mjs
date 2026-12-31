/**
 * @fileoverview Builds content/ into www/.
 *
 *     Markdown, EJS, and HTML files that start with front matter become
 *     pages: rendered into their layout (layouts/<layout>.ejs) and then into
 *     layouts/base.ejs. Everything else in content/ is copied as is, and so
 *     is all of content/tools/, whatever it holds.
 *
 *     Fails, listing every problem, when nav.mjs and the docs pages disagree
 *     or a link or image leads nowhere. Lists the draft pages when it's done.
 *
 *     Usage: node scripts/build.mjs
 */
import { readdir, readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { join, dirname, extname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ejs from 'ejs';
import { parseFrontMatter, hasFrontMatter, renderMarkdown, escapeHtml, highlight } from './markdown.mjs';
import { imageSize, addImageSizes } from './images.mjs';
import { openOffsiteLinksInNewTab } from './links.mjs';
import { urlFor, outFor, checkNav, brokenLinks, besidePage } from './checks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = join(ROOT, 'content');
const LAYOUTS = join(ROOT, 'layouts');
const WWW = join(ROOT, 'www');

/** What every page knows about the site. */
const SITE = {
  name: 'PaperPCB',
  origin: 'https://paperpcb.org',
  description: 'Tools and techniques for making printed circuit boards at home, with a desktop cutting machine.',
  year: new Date().getFullYear(),
};

/**
 * Every file under a folder, skipping dotfiles.
 * @param {string} dir
 * @return {!Promise<!Array<string>>} Paths relative to dir, with forward
 *     slashes, sorted.
 */
async function walk(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath ?? e.path, e.name)).split(sep).join('/'))
    .filter((rel) => !rel.split('/').some((part) => part.startsWith('.')))
    .sort();
}

/**
 * Folders in content/ the build copies without reading: nothing in them is
 * a page, and their links aren't checked (research/STRUCTURE.md "tools/"
 * and "studio/").
 */
const RAW_FOLDERS = ['tools/', 'studio/'];

/**
 * Whether a file in content/ is a page: any .md or .ejs, and an .html only
 * when it starts with front matter (so a raw HTML file can be copied as is).
 * Nothing in a raw folder is.
 * @param {string} rel
 * @param {string} text The file, for an .html.
 * @return {boolean}
 */
export function isPage(rel, text) {
  if (RAW_FOLDERS.some((folder) => rel.startsWith(folder))) return false;
  if (/\.(md|ejs)$/.test(rel)) return true;
  return rel.endsWith('.html') && hasFrontMatter(text);
}

/**
 * Each docs link from nav.mjs, in order, with its chapter.
 * @param {!Object} nav
 * @return {!Array<{label: string, path: string, chapter: !Object}>}
 */
function flatLinks(nav) {
  return nav.chapters.flatMap((chapter) => chapter.links.map((link) => ({ ...link, chapter })));
}

/**
 * The header link a page sits under: the one whose path is the longest
 * start of the page's URL, so /docs/examples/… is under Examples, not Docs.
 * @param {!Object} nav
 * @param {string} url
 * @return {?string} The header link's path.
 */
function headerSection(nav, url) {
  let best = null;
  for (const { path } of nav.header) {
    const base = path.split('/').slice(0, 3).join('/');
    if ((url === base || url.startsWith(base + '/')) && (!best || base.length > best.base.length)) {
      best = { path, base };
    }
  }
  return best?.path ?? null;
}

/**
 * Builds the site.
 * @return {!Promise<{pages: number, drafts: !Array<string>, problems: !Array<string>}>}
 */
export async function build() {
  const navModule = await import(pathToFileURL(join(ROOT, 'nav.mjs')).href + '?' + Date.now());
  const nav = navModule.default;
  const links = flatLinks(nav);
  const problems = [];

  // Empty www/ but keep the folder (and Dropbox's ignore flag on it).
  await mkdir(WWW, { recursive: true });
  for (const entry of await readdir(WWW)) {
    await rm(join(WWW, entry), { recursive: true, force: true });
  }

  // Sort content/ into pages and files to copy.
  const pages = [];
  const copied = [];
  for (const rel of await walk(CONTENT)) {
    const text = /\.(md|ejs|html)$/.test(rel) ? await readFile(join(CONTENT, rel), 'utf8') : '';
    if (isPage(rel, text)) {
      const { data, body } = parseFrontMatter(text);
      pages.push({ rel, url: urlFor(rel), out: outFor(rel), data, body });
    } else {
      copied.push(rel);
    }
  }

  // nav.mjs and the docs pages must agree.
  const docsUrls = pages.map((p) => p.url).filter((url) => url === '/docs' || url.startsWith('/docs/'));
  problems.push(...checkNav(nav, docsUrls));

  for (const rel of copied) {
    await mkdir(dirname(join(WWW, rel)), { recursive: true });
    await copyFile(join(CONTENT, rel), join(WWW, rel));
  }

  // Image sizes, looked up by URL path and remembered.
  const sizes = new Map();
  const copiedSet = new Set(copied);
  /**
   * @param {string} src As written in the page.
   * @param {string} pageUrl
   * @return {?{width: number, height: number}}
   */
  const sizeOf = (src, pageUrl) => {
    if (/^[a-z]+:|^\/\//i.test(src)) return null;
    const rel = decodeURIComponent(new URL(src, 'https://example.org' + pageUrl).pathname).slice(1);
    if (!copiedSet.has(rel)) return null;
    if (!sizes.has(rel)) sizes.set(rel, null);
    return sizes.get(rel);
  };
  for (const rel of copied) {
    if (/\.(svg|png|jpe?g|gif)$/i.test(rel)) {
      sizes.set(rel, imageSize(await readFile(join(CONTENT, rel)), extname(rel)));
    }
  }

  // Render each page.
  const written = new Map();
  for (const page of pages) {
    const { data, url } = page;
    const index = links.findIndex((link) => link.path === url);
    const link = links[index];
    const isDocs = url === '/docs' || url.startsWith('/docs/');
    const info = {
      url,
      // The page's file in the repo, for "Edit this page on GitHub".
      source: 'content/' + page.rel,
      layout: data.layout || (isDocs ? 'docs' : 'page'),
      title: data.title || link?.label || SITE.name,
      description: data.description || SITE.description,
      draft: Boolean(data.draft),
      // A docs page missing from nav.mjs is already a problem; give it a
      // stand-in chapter so it still builds and its links still get checked.
      chapter: link?.chapter ?? (isDocs ? { label: 'Docs', links: [] } : null),
      link: link ?? null,
      prev: index > 0 ? links[index - 1] : null,
      next: index >= 0 && index < links.length - 1 ? links[index + 1] : null,
      section: headerSection(nav, url),
      styles: (data.styles || []).map((name) => besidePage(page.rel, name)),
      scripts: (data.scripts || []).map((name) => besidePage(page.rel, name)),
      toc: [],
      data,
    };
    const context = { site: SITE, nav, page: info, escapeHtml, highlight };

    let body = page.body;
    if (page.rel.endsWith('.md')) {
      const rendered = renderMarkdown(body);
      body = rendered.html;
      info.toc = rendered.toc;
    } else if (page.rel.endsWith('.ejs')) {
      body = ejs.render(body, context, { filename: join(CONTENT, page.rel) });
    }

    let html;
    try {
      const main = await ejs.renderFile(join(LAYOUTS, info.layout + '.ejs'), { ...context, body });
      html = await ejs.renderFile(join(LAYOUTS, 'base.ejs'), { ...context, main });
    } catch (error) {
      const lines = error.message.split('\n').filter((line) => line.trim());
      problems.push(`${page.rel}: ${lines.at(-1)} (${lines[0].replace(ROOT + '/', '')})`);
      continue;
    }
    html = addImageSizes(html, (src) => sizeOf(src, url));
    html = openOffsiteLinksInNewTab(html, SITE.origin);

    await mkdir(dirname(join(WWW, page.out)), { recursive: true });
    await writeFile(join(WWW, page.out), html);
    written.set(page.out, { url, html, draft: info.draft });
  }

  // sitemap.xml: every page but the 404.
  const urls = [...written.values()].map((p) => p.url).filter((url) => url !== '/404');
  const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map((url) => `  <url><loc>${escapeHtml(SITE.origin + url)}</loc></url>\n`).join('')
    + '</urlset>\n';
  await writeFile(join(WWW, 'sitemap.xml'), sitemap);

  // Every link and image must lead to a file that's there.
  const files = new Set([...copied, ...written.keys(), 'sitemap.xml']);
  for (const [out, { url, html }] of written) {
    for (const ref of brokenLinks(html, url, files)) {
      problems.push(`${out}: "${ref}" leads nowhere.`);
    }
  }

  const drafts = [...written.values()].filter((p) => p.draft).map((p) => p.url);
  return { pages: written.size, drafts, problems };
}

/** Builds, reports, and exits with 1 when there are problems. */
async function main() {
  const started = Date.now();
  const { pages, drafts, problems } = await build();
  if (drafts.length) {
    console.log(`Drafts (${drafts.length}): ${drafts.join(', ')}`);
  }
  if (problems.length) {
    console.error(`\nThe build found ${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
    for (const problem of problems) console.error('  - ' + problem);
    process.exitCode = 1;
    return;
  }
  console.log(`Built ${pages} pages into www/ in ${Date.now() - started} ms.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
