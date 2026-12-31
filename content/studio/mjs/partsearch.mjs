/**
 * @fileoverview Searches the index of KiCad's footprints that
 * scripts/kicad/build.mjs writes (research/studio/KICAD.md "Searching").
 * Pure: no DOM, no fetch.
 */

/** Where each field is in an entry of the index's parts. */
export const FIELD = {library: 0, name: 1, descr: 2, tags: 3, pads: 4, kind: 5, w: 6, h: 7, minGap: 8};

/** The kinds of part, as the index names them, and as a person reads them. */
export const KINDS = {t: 'Through-hole', s: 'Surface mount', m: 'Both', n: 'No copper'};

/**
 * Readies an index for searching: each part gets the text it is searched
 * by, in lower case.
 * @param {!Object} index The parsed index.json.
 * @return {!Object} The same index, with `texts` beside `parts`.
 */
export function prepareIndex(index) {
  index.texts = index.parts.map((part) =>
    (part[FIELD.name] + ' ' + index.libraries[part[FIELD.library]] + ' ' + part[FIELD.descr] + ' ' + part[FIELD.tags]).toLowerCase());
  return index;
}

/**
 * @param {!Object} index From prepareIndex().
 * @param {!Object} what
 * @param {string=} what.query Words, all of which a part must have somewhere
 *     in its name, library, description or tags.
 * @param {string=} what.kind 't', 's' or '' for any.
 * @param {number=} what.minGap The smallest gap between pads a part may
 *     have, in millimetres; 0 for any. A part with one pad always passes.
 * @param {number=} what.maxPads The most pads; 0 for any.
 * @param {number=} limit The most results to return.
 * @return {{total: number, results: !Array<number>}} How many parts match,
 *     and the positions in index.parts of the best of them.
 */
export function searchParts(index, what = {}, limit = 100) {
  const words = String(what.query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = [];
  for (let i = 0; i < index.parts.length; i++) {
    const part = index.parts[i];
    if (what.kind && part[FIELD.kind] !== what.kind) continue;
    if (what.minGap && part[FIELD.minGap] !== null && part[FIELD.minGap] < what.minGap) continue;
    if (what.maxPads && part[FIELD.pads] > what.maxPads) continue;
    const text = index.texts[i];
    if (!words.every((word) => text.includes(word))) continue;
    const name = part[FIELD.name].toLowerCase();
    // A word in the name counts for more than one in the description, and
    // one the name starts with for more again. Then the simpler part first.
    let score = 0;
    for (const word of words) score += name.startsWith(word) ? 3 : name.includes(word) ? 2 : 0;
    found.push([score, part[FIELD.pads], name.length, i]);
  }
  found.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
  return {total: found.length, results: found.slice(0, limit).map((entry) => entry[3])};
}
