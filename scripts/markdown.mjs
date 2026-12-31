/**
 * @fileoverview Front matter, and Markdown to the HTML docs.css
 *     expects: each <h2> and what follows it in a <section>, each <h2> with
 *     a "#" anchor, code highlighted at build time, and the "Jump to" list.
 */
import { Marked } from 'marked';
import { parse as parseYaml } from 'yaml';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import cpp from 'highlight.js/lib/languages/cpp';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('cpp', cpp);
hljs.registerAliases(['js', 'mjs'], { languageName: 'javascript' });
hljs.registerAliases(['html'], { languageName: 'xml' });
hljs.registerAliases(['sh', 'shell'], { languageName: 'bash' });
hljs.registerAliases(['arduino', 'ino', 'c++'], { languageName: 'cpp' });

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Splits a page's text into its front matter and the rest.
 * @param {string} text The whole file.
 * @return {{data: !Object, body: string}} The front matter (empty if there's
 *     none) and the text after it.
 */
export function parseFrontMatter(text) {
  const match = text.match(FRONT_MATTER);
  if (!match) return { data: {}, body: text };
  return { data: parseYaml(match[1]) || {}, body: text.slice(match[0].length) };
}

/**
 * Whether a file starts with front matter.
 * @param {string} text The whole file.
 * @return {boolean}
 */
export function hasFrontMatter(text) {
  return FRONT_MATTER.test(text);
}

/**
 * Turns heading text into an id.
 * @param {string} text The heading's plain text.
 * @return {string} Lowercase letters, digits and dashes; never empty and
 *     never starting with a digit.
 */
export function slugify(text) {
  let id = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (/^[0-9]/.test(id)) id = 'id-' + id;
  return id || 'id';
}

/**
 * Escapes text for HTML.
 * @param {string} text
 * @return {string}
 */
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Highlights code with highlight.js, or only escapes it when the language
 * is missing or unknown.
 * @param {string} code
 * @param {string=} lang A fence's language, like "js" or "html".
 * @return {string} HTML for inside <code>.
 */
export function highlight(code, lang) {
  if (lang && hljs.getLanguage(lang)) {
    return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
  }
  return escapeHtml(code);
}

/**
 * Renders a docs page's Markdown.
 * @param {string} markdown The page, without its front matter.
 * @return {{html: string, toc: !Array<{id: string, label: string}>}} The
 *     sections, and one "Jump to" entry for each <h2>.
 */
export function renderMarkdown(markdown) {
  const toc = [];
  const used = new Set();

  /**
   * An id for a heading that no earlier heading on the page has taken.
   * @param {string} text
   * @return {string}
   */
  const uniqueId = (text) => {
    const base = slugify(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  };

  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }) {
        const inner = this.parser.parseInline(tokens);
        if (depth !== 2) return `<h${depth}>${inner}</h${depth}>\n`;
        const id = uniqueId(text);
        // "1. Design it" is listed as "Design it".
        toc.push({ id, label: text.replace(/^\d+\.\s+/, '') });
        return `<h2>${inner}<a href="#${id}" id="${id}" class="secondary" tabindex="-1">#</a></h2>\n`;
      },
      code({ text, lang }) {
        const language = (lang || '').trim().split(/\s+/)[0];
        const cls = language ? ` class="hljs language-${escapeHtml(language)}"` : ' class="hljs"';
        return `<pre><code${cls}>${highlight(text, language)}</code></pre>\n`;
      },
    },
  });

  const tokens = marked.lexer(markdown);
  const groups = [[]];
  for (const token of tokens) {
    if (token.type === 'heading' && token.depth === 2 && groups.at(-1).length) {
      groups.push([]);
    }
    groups.at(-1).push(token);
  }

  const html = groups
    .filter((group) => group.some((token) => token.type !== 'space'))
    .map((group) => {
      group.links = tokens.links;
      return `<section>\n${marked.parser(group)}</section>\n`;
    })
    .join('\n');

  return { html, toc };
}
