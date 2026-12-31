/**
 * @fileoverview Ids, and where things are kept in the database and in
 * Storage (research/studio/DATA.md "The tree"). Apart from Store.mjs because
 * that file imports Firebase, and the tests and the mock must load without
 * it. Pure: no DOM, no Firebase.
 */

const ID = /^[0-9a-z]{14}$/;
const HASH = /^[0-9a-f]{64}$/;
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

let lastTime = 0;

/**
 * A new id for a board or an object: nine characters of the time and five
 * random ones. Ids sort in the order they were made, which is how a saved
 * board keeps its drawing order (research/studio/DATA.md "Ids").
 * @param {number=} now Milliseconds, for tests.
 * @return {string}
 */
export function newId(now = Date.now()) {
  // Never the same millisecond twice, so two ids made together still sort.
  lastTime = Math.max(now, lastTime + 1);
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let random = '';
  for (const byte of bytes) random += ALPHABET[byte % ALPHABET.length];
  return lastTime.toString(36).padStart(9, '0') + random;
}

/**
 * @param {*} id
 * @return {boolean} Whether it is an id newId() could have made.
 */
export function isId(id) {
  return typeof id === 'string' && ID.test(id);
}

/**
 * @param {*} hash
 * @return {boolean} Whether it is a SHA-256 in hex, an image's name.
 */
export function isHash(hash) {
  return typeof hash === 'string' && HASH.test(hash);
}

/**
 * Splits a slash separated path into keys, refusing anything the database
 * would reject or that climbs.
 * @param {string} path
 * @return {!Array<string>}
 */
export function splitPath(path) {
  const keys = String(path).split('/').filter((key) => key !== '');
  for (const key of keys) {
    if (key === '..' || /[.$#\[\]\x00-\x1f\x7f]/.test(key)) {
      throw new Error('Illegal path segment "' + key + '" in "' + path + '"');
    }
  }
  return keys;
}

/** @return {string} The list of one person's boards. */
export function boardsPath(uid) {
  return 'boards/' + uid;
}

/** @return {string} One board's entry in the list. */
export function boardPath(uid, boardId) {
  return 'boards/' + uid + '/' + boardId;
}

/** @return {string} One board's objects. */
export function boardObjectsPath(uid, boardId) {
  return 'boardObjects/' + uid + '/' + boardId;
}

/** @return {string} An image in Storage, named by the hash of its bytes. */
export function imagePath(uid, hash) {
  return 'images/' + uid + '/' + hash;
}

/** @return {string} A board's thumbnail in Storage. */
export function thumbnailPath(uid, boardId) {
  return 'thumbnails/' + uid + '/' + boardId;
}

/**
 * The board an address names: /studio/{boardId}.
 * @param {string} pathname
 * @return {?string} The id, or null when the address names no board.
 */
export function boardIdFromPath(pathname) {
  const match = /^\/studio\/([0-9a-z]{14})$/.exec(String(pathname));
  return match ? match[1] : null;
}
