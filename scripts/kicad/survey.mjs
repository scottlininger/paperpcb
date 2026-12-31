/**
 * @fileoverview Reads every footprint in a KiCad footprint library and
 * reports what is in it: how many, of what kinds, what our reader does not
 * understand, and how many a cutter could make (research/studio/KICAD.md).
 *
 *   node scripts/kicad/survey.mjs [folder]     prints the report
 *   node scripts/kicad/survey.mjs --json       prints it as JSON
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { measureFootprint, readFootprint } from '../../content/studio/mjs/kicadfootprint.mjs';
import { libraryFolder } from './snapshot.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const folder = args.find((a) => !a.startsWith('--')) || libraryFolder();

const count = (map, key, by = 1) => map.set(key, (map.get(key) || 0) + by);
const top = (map, n = 50) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);

const stats = {
  folder, libraries: 0, footprints: 0, failed: [],
  padTypes: new Map(), padShapes: new Map(), graphics: new Map(), layers: new Map(), attrs: new Map(),
  unknown: new Map(), customPadExtras: 0, polyWithArcs: 0, rotatedPads: new Map(), noCopper: 0,
  padCount: new Map(), kind: new Map(), gap: new Map(), gapByKind: new Map(), noDescr: 0, noTags: 0,
  bytes: 0, biggest: [],
};

/** Which bucket a smallest gap falls in. The limits are guesses to be tuned on a real cutter. */
function gapBucket(gap) {
  if (gap === null) return 'one pad or none';
  if (gap < 0.2) return 'under 0.2 mm';
  if (gap < 0.4) return '0.2 to 0.4 mm';
  if (gap < 0.8) return '0.4 to 0.8 mm';
  if (gap < 1.5) return '0.8 to 1.5 mm';
  return '1.5 mm and over';
}

function padBucket(n) {
  if (n <= 2) return String(n);
  if (n <= 8) return '3 to 8';
  if (n <= 20) return '9 to 20';
  if (n <= 64) return '21 to 64';
  return 'over 64';
}

for (const library of readdirSync(folder).filter((name) => name.endsWith('.pretty')).sort()) {
  stats.libraries++;
  for (const file of readdirSync(join(folder, library)).filter((name) => name.endsWith('.kicad_mod'))) {
    stats.footprints++;
    const text = readFileSync(join(folder, library, file), 'utf8');
    stats.bytes += text.length;
    let footprint;
    try {
      footprint = readFootprint(text);
    } catch (e) {
      stats.failed.push(library + '/' + file + ': ' + e.message);
      continue;
    }
    for (const pad of footprint.pads) {
      count(stats.padTypes, pad.type);
      count(stats.padShapes, pad.shape);
      if (pad.rot % 90 !== 0) count(stats.rotatedPads, 'not a right angle');
      else if (pad.rot) count(stats.rotatedPads, 'a right angle');
      if (pad.otherPrimitives) stats.customPadExtras++;
    }
    for (const graphic of footprint.graphics) {
      count(stats.graphics, graphic.kind);
      count(stats.layers, graphic.layer);
      if (graphic.hasArcs) stats.polyWithArcs++;
    }
    for (const attr of footprint.attr) count(stats.attrs, attr);
    for (const tag of footprint.unknown) count(stats.unknown, tag);
    if (!footprint.descr) stats.noDescr++;
    if (!footprint.tags) stats.noTags++;

    const m = measureFootprint(footprint);
    if (!m.pads) stats.noCopper++;
    const kind = !m.pads ? 'no copper' : m.tht && m.smd ? 'mixed' : m.tht ? 'through-hole' : 'surface mount';
    count(stats.kind, kind);
    count(stats.padCount, padBucket(m.pads));
    const bucket = gapBucket(m.minGap);
    count(stats.gap, bucket);
    count(stats.gapByKind, kind + ' | ' + bucket);
    stats.biggest.push([m.pads, library.replace('.pretty', '') + ':' + footprint.name]);
  }
}
stats.biggest = stats.biggest.sort((a, b) => b[0] - a[0]).slice(0, 5);

const plain = Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, value instanceof Map ? Object.fromEntries(top(value)) : value]));
if (asJson) {
  console.log(JSON.stringify(plain, null, 2));
} else {
  const show = (title, map) => {
    console.log('\n' + title);
    for (const [key, n] of top(map)) console.log('  ' + String(n).padStart(7) + '  ' + key);
  };
  console.log(`${stats.footprints} footprints in ${stats.libraries} libraries, ${(stats.bytes / 1048576).toFixed(0)} MB of text`);
  console.log(`${stats.failed.length} could not be read` + (stats.failed.length ? ': ' + stats.failed.slice(0, 5).join('; ') : ''));
  show('Kind of part', stats.kind);
  show('Pads per footprint', stats.padCount);
  show('Smallest gap between two pads', stats.gap);
  show('Kind and smallest gap', stats.gapByKind);
  show('Pad types', stats.padTypes);
  show('Pad shapes', stats.padShapes);
  show('Rotated pads', stats.rotatedPads);
  show('Graphics', stats.graphics);
  show('Graphics by layer', stats.layers);
  show('Attributes', stats.attrs);
  show('Entries not read', stats.unknown);
  console.log(`\nCustom pads with primitives other than polygons: ${stats.customPadExtras}`);
  console.log(`Polygons with arcs in them: ${stats.polyWithArcs}`);
  console.log(`Without a description: ${stats.noDescr}; without tags: ${stats.noTags}`);
  console.log('Most pads: ' + stats.biggest.map(([n, name]) => `${name} (${n})`).join(', '));
}
