/**
 * @fileoverview A person's saved boards, over a Store: the list, and each
 * board's objects (research/studio/DATA.md "The tree"). It knows nothing of
 * the canvas: an object is a string under its id.
 */
import {blobToDataUrl} from './imagerefs.mjs';
import {boardObjectsPath, boardPath, boardsPath, isId, thumbnailPath} from './storeKeys.mjs';

/**
 * The version of a saved board's records: the one there is. A board of any
 * other version is not opened.
 */
export const BOARD_VERSION = 1;

/** The longest name, as the rules have it. */
export const MAX_BOARD_NAME_LENGTH = 100;

/** What a board with no name is called. */
export const DEFAULT_BOARD_NAME = 'Untitled-PCB';

/**
 * @param {*} name
 * @return {string} A name the rules accept: trimmed, not empty, not too
 *     long.
 */
export function cleanBoardName(name) {
  const clean = String(name ?? '').trim().slice(0, MAX_BOARD_NAME_LENGTH).trim();
  return clean || DEFAULT_BOARD_NAME;
}

export default class Boards {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.store A Store.
   */
  constructor(settings) {
    this.store = settings.store;
  }

  /**
   * @param {string} uid
   * @return {!Promise<!Array<!Object>>} The person's boards, the one saved
   *     last first: {id, name, createdAt, updatedAt, thumbnail}.
   */
  async list(uid) {
    const found = (await this.store.get(boardsPath(uid))) || {};
    return Object.entries(found)
      .filter(([id, board]) => isId(id) && board && typeof board === 'object')
      .map(([id, board]) => ({
        id,
        name: cleanBoardName(board.name),
        createdAt: Number(board.createdAt) || 0,
        updatedAt: Number(board.updatedAt) || 0,
        thumbnail: Number(board.thumbnail) || 0,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /**
   * @param {string} uid
   * @param {string} boardId
   * @return {!Promise<?{name: string, version: number, records: !Map<string, string>}>}
   *     The board, its records in id order, or null when there is none.
   */
  async load(uid, boardId) {
    const board = await this.store.get(boardPath(uid, boardId));
    if (!board) return null;
    const found = (await this.store.get(boardObjectsPath(uid, boardId))) || {};
    const records = new Map();
    for (const id of Object.keys(found).sort()) {
      if (isId(id) && typeof found[id] === 'string') records.set(id, found[id]);
    }
    return {name: cleanBoardName(board.name), version: Number(board.version) || 0, records};
  }

  /**
   * Writes what changed, and the board's entry in the list, in one write.
   * @param {string} uid
   * @param {string} boardId
   * @param {!Object} what
   * @param {string} what.name
   * @param {!Map<string, string>} what.changed Records to write.
   * @param {!Array<string>} what.removed Ids to delete.
   * @param {boolean} what.isNew Whether this is the board's first save.
   * @param {boolean=} what.thumbnail Whether a thumbnail was just stored.
   * @return {!Promise<void>}
   */
  async save(uid, boardId, what) {
    const board = boardPath(uid, boardId);
    const objects = boardObjectsPath(uid, boardId);
    const changes = {
      [board + '/name']: cleanBoardName(what.name),
      [board + '/updatedAt']: this.store.serverTime(),
      [board + '/version']: BOARD_VERSION,
    };
    if (what.isNew) changes[board + '/createdAt'] = this.store.serverTime();
    if (what.thumbnail) changes[board + '/thumbnail'] = this.store.serverTime();
    for (const [id, record] of what.changed) changes[objects + '/' + id] = record;
    for (const id of what.removed) changes[objects + '/' + id] = null;
    await this.store.update(changes);
  }

  /**
   * @param {string} uid
   * @param {string} boardId
   * @param {string} name
   * @return {!Promise<void>}
   */
  async rename(uid, boardId, name) {
    await this.store.update({[boardPath(uid, boardId) + '/name']: cleanBoardName(name)});
  }

  /**
   * Deletes a board: its entry, its objects and its thumbnail. Its images
   * stay, because another board may use them.
   * @param {string} uid
   * @param {string} boardId
   * @return {!Promise<void>}
   */
  async remove(uid, boardId) {
    await this.store.update({
      [boardPath(uid, boardId)]: null,
      [boardObjectsPath(uid, boardId)]: null,
    });
    try {
      await this.store.removeBlob(thumbnailPath(uid, boardId));
    } catch (e) {
      // The board is gone; a thumbnail left behind shows nowhere.
      console.warn('[boards] could not delete a thumbnail', e);
    }
  }

  /**
   * @param {string} uid
   * @param {string} boardId
   * @param {!Blob} blob
   * @return {!Promise<void>}
   */
  async putThumbnail(uid, boardId, blob) {
    await this.store.putBlob(thumbnailPath(uid, boardId), blob);
  }

  /**
   * @param {string} uid
   * @param {string} boardId
   * @return {!Promise<?string>} The thumbnail as a data URL, or null.
   */
  async thumbnail(uid, boardId) {
    const blob = await this.store.getBlob(thumbnailPath(uid, boardId));
    return blob ? blobToDataUrl(blob) : null;
  }
}
