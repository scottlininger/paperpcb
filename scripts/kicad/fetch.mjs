/**
 * @fileoverview Downloads a release of KiCad's footprint library and unpacks
 * it into the cache (scripts/kicad/snapshot.mjs), unless it is there
 * already.
 *
 *   node scripts/kicad/fetch.mjs            the pinned release
 *   node scripts/kicad/fetch.mjs 11.0.0     another one
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, PROJECT_URL, RELEASE, libraryFolder } from './snapshot.mjs';

const release = process.argv[2] || RELEASE;
if (!/^[0-9A-Za-z.-]+$/.test(release)) throw new Error('Not a release name: ' + release);
const folder = libraryFolder(release);

if (existsSync(join(folder, 'LICENSE.md'))) {
  console.log(`Release ${release} is already at ${folder}`);
} else {
  mkdirSync(CACHE, { recursive: true });
  const archive = join(CACHE, `footprints-${release}.tar.gz`);
  console.log(`Downloading release ${release}…`);
  // The site's own archive address: GitLab's API refuses this download from Node (406).
  const response = await fetch(`${PROJECT_URL}/-/archive/${release}/kicad-footprints-${release}.tar.gz`);
  if (!response.ok) throw new Error(`GitLab answered ${response.status} for release ${release}`);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  // The archive's one top folder is named after the commit: drop it.
  execFileSync('tar', ['-xzf', archive, '-C', folder, '--strip-components=1']);
  rmSync(archive);
  console.log(`Unpacked to ${folder}`);
}
