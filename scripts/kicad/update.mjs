/**
 * @fileoverview Says whether KiCad has released a newer footprint library
 * than the one pinned in snapshot.mjs, and what changed between two
 * releases (research/studio/KICAD.md "Keeping it up to date").
 *
 *   node scripts/kicad/update.mjs                 the pinned release and the newest
 *   node scripts/kicad/update.mjs 10.0.9 11.0.0   what changed between two (each fetched first)
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { API, RELEASE, libraryFolder } from './snapshot.mjs';

/** Every footprint of a release: "Library/name" to the hash of its file. */
function footprintsOf(release) {
  const folder = libraryFolder(release);
  if (!existsSync(folder)) throw new Error(`Release ${release} is not fetched: node scripts/kicad/fetch.mjs ${release}`);
  const found = new Map();
  for (const library of readdirSync(folder).filter((name) => name.endsWith('.pretty'))) {
    for (const file of readdirSync(join(folder, library)).filter((name) => name.endsWith('.kicad_mod'))) {
      const text = readFileSync(join(folder, library, file), 'utf8')
        // Not a change to the footprint: the format's date and the tool that wrote it.
        .replace(/\(version [^)]*\)|\(generator[^)]*\)|\(generator_version [^)]*\)|\(tedit [^)]*\)/g, '');
      found.set(library.replace('.pretty', '') + '/' + file.replace('.kicad_mod', ''), createHash('sha1').update(text).digest('hex'));
    }
  }
  return found;
}

const [from, to] = process.argv.slice(2);
if (from && to) {
  const before = footprintsOf(from), after = footprintsOf(to);
  const added = [...after.keys()].filter((name) => !before.has(name));
  const removed = [...before.keys()].filter((name) => !after.has(name));
  const changed = [...after.keys()].filter((name) => before.has(name) && before.get(name) !== after.get(name));
  console.log(`${from} has ${before.size} footprints, ${to} has ${after.size}`);
  console.log(`added ${added.length}, removed ${removed.length}, changed ${changed.length}`);
  const sample = (title, list) => { if (list.length) console.log(`${title}: ${list.slice(0, 8).join(', ')}${list.length > 8 ? ', …' : ''}`); };
  sample('Added', added);
  sample('Removed', removed);
  sample('Changed', changed);
} else {
  const tags = await (await fetch(`${API}/repository/tags?per_page=100`)).json();
  const names = tags.map((tag) => tag.name);
  const stable = names.filter((name) => /^\d+\.\d+\.\d+$/.test(name));
  const dated = (name) => { const tag = tags.find((t) => t.name === name); return tag ? `${name} (${String(tag.commit.committed_date).slice(0, 10)})` : name; };
  console.log(`Pinned: ${dated(RELEASE)}`);
  console.log(`Newest release: ${dated(stable[0])}`);
  console.log(`Newest tag of any kind: ${dated(names[0])}`);
  console.log(`Recent releases: ${stable.slice(0, 8).map(dated).join(', ')}`);
  if (stable[0] !== RELEASE) console.log(`\nTo see what changed: node scripts/kicad/fetch.mjs ${stable[0]} && node scripts/kicad/update.mjs ${RELEASE} ${stable[0]}`);
}
