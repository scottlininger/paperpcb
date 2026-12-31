/**
 * @fileoverview Builds Studio's parts search from a snapshot of KiCad's
 * footprint library (research/studio/KICAD.md "What is built"): one index of
 * every footprint, small enough to search in the browser, and one file per
 * library holding its footprints, fetched when one is looked at.
 *
 *   node scripts/kicad/build.mjs
 *
 * It writes content/studio/kicad/, which is gitignored: the output is a
 * redistributed form of the library, and whether to host it is undecided.
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureFootprint, readFootprint } from '../../content/studio/mjs/kicadfootprint.mjs';
import { PROJECT_URL, RELEASE, libraryFolder } from './snapshot.mjs';

const OUT = fileURLToPath(new URL('../../content/studio/kicad/', import.meta.url));
const source = libraryFolder();

/** Numbers to a thousandth of a millimetre: a tenth of what a fab can make. */
const round = (key, value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);

/** A footprint with only what the picture and the pins need. */
function pack(footprint) {
  return {
    name: footprint.name,
    reference: footprint.reference,
    pads: footprint.pads.map(({ layers, ...pad }) => pad),
    graphics: footprint.graphics.filter((g) => g.layer === 'F.SilkS' || g.layer === 'F.Fab'),
  };
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'lib'), { recursive: true });

const libraries = [];
const parts = [];
let bytes = 0;
for (const folder of readdirSync(source).filter((name) => name.endsWith('.pretty')).sort()) {
  const library = folder.replace(/\.pretty$/, '');
  const footprints = {};
  for (const file of readdirSync(join(source, folder)).filter((name) => name.endsWith('.kicad_mod')).sort()) {
    const footprint = readFootprint(readFileSync(join(source, folder, file), 'utf8'));
    const m = measureFootprint(footprint);
    const kind = !m.pads ? 'n' : m.tht && m.smd ? 'm' : m.tht ? 't' : 's';
    footprints[footprint.name] = pack(footprint);
    parts.push([libraries.length, footprint.name, footprint.descr, footprint.tags, m.pads, kind, m.w, m.h, m.minGap]);
  }
  const json = JSON.stringify(footprints, round);
  writeFileSync(join(OUT, 'lib', library + '.json'), json);
  bytes += json.length;
  libraries.push(library);
}

const index = {
  source: PROJECT_URL,
  release: RELEASE,
  license: 'CC-BY-SA-4.0 WITH KiCad-libraries-exception',
  // What each entry of parts holds, in order.
  fields: ['library', 'name', 'descr', 'tags', 'pads', 'kind', 'w', 'h', 'minGap'],
  libraries,
  parts,
};
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, round));
// The library's own licence travels with any copy of it.
copyFileSync(join(source, 'LICENSE.md'), join(OUT, 'LICENSE.md'));

const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
console.log(`${parts.length} footprints from ${libraries.length} libraries, release ${RELEASE}`);
console.log(`index.json ${mb(statSync(join(OUT, 'index.json')).size)}, libraries ${mb(bytes)} in ${libraries.length} files`);
