/**
 * Builds database.rules.json from rules/database.rules.src
 * (research/studio/SECURITY.md "Rules"). The rules language has no
 * includes, so a set of field checks needed in more than one place is
 * written once in a rules/*.rules file and pulled in by a line like
 *
 *     @include account,
 *
 * which becomes that file's text, indented to the line, keeping its comma.
 * Textual on purpose: the rules files carry comments, which a JSON parser
 * would drop. The built file is committed, so git and the Firebase console
 * show exactly what is deployed; scripts/tests/rules.test.mjs fails when it
 * is stale.
 *
 *   node rules/build.mjs          writes database.rules.json
 *   node rules/build.mjs --check  exits 1 if it would change it
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES = dirname(fileURLToPath(import.meta.url));
const OUT = join(RULES, '..', 'database.rules.json');
const INCLUDE = /^(\s*)@include ([a-z0-9/_-]+)(,?)\s*$/;

/**
 * @param {string} name A fragment under rules/, without .rules.
 * @param {string[]} seen Includes being expanded, to refuse a loop.
 * @return {string}
 */
function fragment (name, seen) {
  if (seen.includes(name)) throw new Error('Include loop: ' + seen.concat(name).join(' > '));
  return expand(readFileSync(join(RULES, name + '.rules'), 'utf8').replace(/\n+$/, ''), seen.concat(name));
}

/**
 * @param {string} text
 * @param {string[]} seen
 * @return {string} The text with every @include line replaced.
 */
export function expand (text, seen = []) {
  return text.split('\n').map(line => {
    const match = INCLUDE.exec(line);
    if (!match) return line;
    const [, indent, name, comma] = match;
    const body = fragment(name, seen).split('\n').map(part => part ? indent + part : part);
    body[body.length - 1] += comma;
    return body.join('\n');
  }).join('\n');
}

/** @return {string} The whole built rules file. */
export function build () {
  return expand(readFileSync(join(RULES, 'database.rules.src'), 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = build();
  const current = (() => { try { return readFileSync(OUT, 'utf8'); } catch (e) { return ''; } })();
  if (process.argv.includes('--check')) {
    if (built !== current) {
      console.error('database.rules.json is stale: run node rules/build.mjs');
      process.exit(1);
    }
  } else if (built !== current) {
    writeFileSync(OUT, built);
    console.log('wrote database.rules.json');
  }
}
