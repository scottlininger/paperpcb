/**
 * @fileoverview Rebuilds www/ whenever content/, layouts/, nav.mjs or the
 *     build's own scripts change. With --serve, also runs `firebase serve`,
 *     which serves www/ with firebase.json's clean URLs, redirects and
 *     headers, as production will, and stops it
 *     on exit.
 *
 *     Usage: node scripts/watch.mjs [--serve]   (npm run watch, npm run dev)
 */
import { watch } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WATCHED = ['content', 'layouts', 'scripts', 'nav.mjs'];
const QUIET_MS = 100;
/** Where `firebase serve` listens. Not 5060: Chrome refuses that port. */
const PORT = '5070';

let building = false;
let again = false;
let timer = null;

/**
 * Runs the build in a fresh process, so changes to nav.mjs and the build's
 * own scripts are picked up. A change during a build queues one more.
 */
function rebuild() {
  if (building) {
    again = true;
    return;
  }
  building = true;
  const started = new Date().toLocaleTimeString();
  console.log(`\n[${started}] Building…`);
  const child = spawn(process.execPath, [join(ROOT, 'scripts/build.mjs')], { stdio: 'inherit' });
  child.on('exit', () => {
    building = false;
    if (again) {
      again = false;
      rebuild();
    }
  });
}

/**
 * Waits for a burst of changes (an editor's save, a folder copy) to settle,
 * then rebuilds once.
 * @param {string} where What changed, for the log.
 */
function changed(where) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log(`Changed: ${where}`);
    rebuild();
  }, QUIET_MS);
}

for (const name of WATCHED) {
  const recursive = !name.endsWith('.mjs');
  watch(join(ROOT, name), { recursive }, (event, file) => {
    if (file && /(^|\/)\.|~$/.test(file)) return;
    changed(recursive && file ? `${name}/${file}` : name);
  });
}

rebuild();
console.log(`Watching ${WATCHED.join(', ')}.`);

if (process.argv.includes('--serve')) {
  const server = spawn('firebase', ['serve', '--only', 'hosting', '--port', PORT], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  const stop = () => {
    server.kill('SIGINT');
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  server.on('exit', (code) => process.exit(code ?? 0));
}
