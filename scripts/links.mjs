/**
 * @fileoverview What the build does to a page's links.
 */

/**
 * Makes every link that leaves the site open in a new tab: an <a> whose
 * href starts with http:// or https:// and isn't on the site's own origin
 * gets target="_blank" and rel="noopener noreferrer". Links that already
 * say where they open are left alone.
 * @param {string} html A whole page.
 * @param {string} origin The site's own origin, like "https://paperpcb.org".
 * @return {string} The page, with its off-site links changed.
 */
export function openOffsiteLinksInNewTab(html, origin) {
  return html.replace(/<a\b([^>]*)>/g, (tag, attrs) => {
    const href = attrs.match(/\shref="(https?:\/\/[^"]*)"/);
    if (!href || href[1] === origin || href[1].startsWith(origin + '/')) return tag;
    if (/\starget=/.test(attrs)) return tag;
    const rel = /\srel=/.test(attrs) ? '' : ' rel="noopener noreferrer"';
    return `<a${attrs} target="_blank"${rel}>`;
  });
}
