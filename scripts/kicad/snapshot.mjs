/**
 * @fileoverview Which release of KiCad's footprint library Studio's parts
 * search is built from, and where its files are kept on this machine
 * (research/studio/KICAD.md "The snapshot"). The files are not in the
 * repository: scripts/kicad/fetch.mjs downloads them.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The release, a tag of the repository below. Change it to move to a newer one. */
export const RELEASE = '10.0.9';

/** KiCad's footprint library, on GitLab. */
export const PROJECT = 'kicad/libraries/kicad-footprints';
export const PROJECT_URL = 'https://gitlab.com/' + PROJECT;

/** GitLab's API for the project. */
export const API = 'https://gitlab.com/api/v4/projects/' + encodeURIComponent(PROJECT);

/**
 * Where snapshots are unpacked: outside the repository, so that fifteen
 * thousand files are neither committed nor synced. PAPERPCB_KICAD_CACHE
 * overrides it.
 */
export const CACHE = process.env.PAPERPCB_KICAD_CACHE || join(homedir(), '.cache', 'paperpcb', 'kicad');

/**
 * @param {string=} release
 * @return {string} The folder a release's .pretty folders are in.
 */
export function libraryFolder(release = RELEASE) {
  return join(CACHE, 'footprints-' + release);
}
