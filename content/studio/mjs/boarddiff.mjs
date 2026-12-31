/**
 * @fileoverview What changed in a board since it was last saved: each
 * top-level object is one record, a string, under its id
 * (research/studio/DATA.md "Saving"). Pure.
 */

/**
 * @param {!Map<string, string>} saved The records as last saved.
 * @param {!Map<string, string>} current The records as the canvas is now.
 * @return {{changed: !Map<string, string>, removed: !Array<string>}} The
 *     records to write (new ones and different ones) and the ids to delete.
 */
export function diffRecords(saved, current) {
  const changed = new Map();
  for (const [id, record] of current) {
    if (saved.get(id) !== record) changed.set(id, record);
  }
  const removed = [];
  for (const id of saved.keys()) {
    if (!current.has(id)) removed.push(id);
  }
  return {changed, removed};
}
