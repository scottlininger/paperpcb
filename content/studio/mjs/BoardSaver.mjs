/**
 * @fileoverview The tie between the drawing on the canvas and a board saved
 * in the person's account (research/studio/DATA.md "Saving"). A drawing is
 * local until its first Save; after that every change is saved a moment
 * later, and only the objects that changed are written.
 */
import Boards, {BOARD_VERSION, DEFAULT_BOARD_NAME, cleanBoardName} from './Boards.mjs';
import ImageStore from './ImageStore.mjs';
import {diffRecords} from './boarddiff.mjs';
import {embedsToRefs, refsToEmbeds} from './imagerefs.mjs';
import {missingImage} from './missingimage.mjs';
import {makeThumbnail} from './thumbnail.mjs';
import {boardIdFromPath, isId, newId} from './storeKeys.mjs';

/** How long after the last change a board is saved, in milliseconds. */
export const SAVE_DELAY = 1500;

/** The longest record the rules accept, in characters. */
export const MAX_RECORD_LENGTH = 1000000;

/** What the header says for each status. */
const STATUS_TEXT = {
  local: '',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Not saved',
};

export default class BoardSaver {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.site The editor.
   * @param {?Object} settings.auth An Auth, or null.
   * @param {?Object} settings.store A Store, or null: with either missing
   *     there is nowhere to save, and Save downloads a file.
   * @param {!Element} settings.element Where the status is written.
   * @param {number=} settings.delay Milliseconds from a change to its save.
   * @param {Window=} settings.window
   */
  constructor(settings) {
    this.site = settings.site;
    this.auth = settings.auth || null;
    this.store = settings.store || null;
    this.element = settings.element;
    this.delay = settings.delay ?? SAVE_DELAY;
    this.window = settings.window || window;
    this.boards = this.store ? new Boards({store: this.store}) : null;
    this.images = this.store ? new ImageStore({store: this.store, placeholder: missingImage}) : null;

    /** The saved board on the canvas, or null while the drawing is local. */
    this.boardId = null;
    /** Its records and name as last saved. */
    this.saved = new Map();
    this.savedName = '';
    /** Whether the board has never been written. */
    this.isNew = false;
    this.status = 'local';
    /** Whether the canvas has changed since the last save began. */
    this.dirty = false;
    /** While the canvas is being replaced, its changes are not edits. */
    this.replacing = false;
    this.timer = null;
    /** The save in flight, so saves never overlap. */
    this.writing = Promise.resolve();
    /** Save, chosen while signed out: done after sign-in. */
    this.wantsSave = false;
    /** A board named by the address, waiting for sign-in. */
    this.wantsOpen = null;
    this.lastUid = null;
  }

  /** @return {boolean} Whether there is an account to save to at all. */
  get enabled() {
    return !!(this.auth && this.store);
  }

  /** @return {?string} Who is signed in. */
  get uid() {
    return this.enabled && this.auth.isSignedIn() ? this.auth.user.uid : null;
  }

  /**
   * Starts listening, and opens the board the address names.
   * @return {!Promise<void>}
   */
  async start() {
    this.render_();
    if (!this.enabled) return;
    this.auth.onChange(() => this.onAuthChange_());
    this.window.addEventListener('beforeunload', (e) => {
      if (this.boardId && (this.dirty || this.status === 'saving')) e.preventDefault();
    });
    // Closing the sign-in dialog without signing in drops what was waiting
    // for it.
    this.site.accountButton.modal._dialog.addEventListener('sl-after-hide', () => {
      if (!this.uid) this.wantsSave = false;
    });
    // The account button is what starts Auth: wait for it to know who is
    // signed in.
    await this.site.accountReady;
    this.lastUid = this.uid;
    const boardId = boardIdFromPath(this.window.location.pathname);
    if (!boardId) return;
    if (this.uid) {
      await this.open(boardId);
    } else {
      this.wantsOpen = boardId;
      this.site.toast('Sign in to open this board', 'lock');
      this.site.accountButton.openSignIn();
    }
  }

  /**
   * The canvas or the board's name changed. Saves a moment later, if the
   * drawing is a saved board.
   */
  touch() {
    if (this.replacing || !this.boardId) return;
    this.dirty = true;
    this.setStatus_('unsaved');
    this.window.clearTimeout(this.timer);
    this.timer = this.window.setTimeout(() => this.flush(), this.delay);
  }

  /**
   * File ▸ Save. Signed out, it opens sign-in and saves afterwards; with
   * nowhere to save, it downloads a file.
   * @return {!Promise<void>}
   */
  async save() {
    if (!this.enabled) {
      this.site.saveToFile();
      return;
    }
    if (!this.uid) {
      this.wantsSave = true;
      this.site.accountButton.openSignIn();
      return;
    }
    if (!this.boardId) {
      this.boardId = newId();
      this.isNew = true;
      this.saved = new Map();
      this.setAddress_();
    }
    this.dirty = true;
    await this.flush();
    if (this.status === 'saved') this.site.toast('Saved to your boards', 'cloud_done');
  }

  /**
   * Saves now whatever is waiting to be saved.
   * @return {!Promise<void>} Resolves when nothing is in flight.
   */
  flush() {
    this.window.clearTimeout(this.timer);
    this.writing = this.writing.then(() => this.write_());
    return this.writing;
  }

  /**
   * Opens a saved board in place of what is on the canvas.
   * @param {string} boardId
   * @return {!Promise<boolean>} Whether it opened.
   */
  async open(boardId) {
    const uid = this.uid;
    if (!uid || !isId(boardId)) return false;
    await this.flush();
    try {
      const loaded = await this.boards.load(uid, boardId);
      if (!loaded) {
        this.site.toast('That board is not in your boards', 'error');
        if (boardIdFromPath(this.window.location.pathname) === boardId) this.setAddress_();
        return false;
      }
      if (loaded.version !== BOARD_VERSION) {
        this.site.toast('That board was saved by a version this editor does not read', 'error');
        return false;
      }
      const missingBefore = this.images.missing.size;
      const objects = [];
      for (const [id, record] of loaded.records) {
        const json = JSON.parse(record);
        await refsToEmbeds(json, (hash, holder) => this.images.get(uid, hash, holder));
        // The record's key is the object's id, whatever the record says.
        json.data = {...json.data, oid: id};
        objects.push(json);
      }
      await this.replace_(async () => {
        await this.site.loadDocument({format: this.site.constructor.FILE_FORMAT, version: this.site.constructor.FILE_VERSION, objects});
        this.site.boardName = loaded.name;
      });
      this.boardId = boardId;
      this.isNew = false;
      this.savedName = loaded.name;
      // The baseline is the canvas as it loaded, so only a real change is
      // written back.
      this.saved = await this.records_(uid);
      this.dirty = false;
      this.setStatus_('saved');
      this.setAddress_();
      const missing = this.images.missing.size - missingBefore;
      if (missing) {
        this.site.toast(missing === 1 ? 'An image is missing from this board' : `${missing} images are missing from this board`, 'broken_image');
      }
      return true;
    } catch (e) {
      console.warn('[boards] could not open', boardId, e);
      this.site.toast('Could not open that board', 'error');
      return false;
    }
  }

  /**
   * File ▸ New: saves the open board, then starts an empty local drawing.
   * @return {!Promise<void>}
   */
  async newBoard() {
    await this.flush();
    await this.clear_();
  }

  /**
   * Loads a file onto the canvas as a local drawing, saving the open board
   * first: the file never overwrites it.
   * @param {!Object} doc A parsed .paperpcb.json.
   * @return {!Promise<void>} Rejects, leaving the canvas as it was, when
   *     the file is refused.
   */
  async openFile(doc) {
    await this.flush();
    await this.replace_(() => this.site.loadDocument(doc));
    this.detach_();
  }

  /**
   * Before signing out: saves the open board, then clears it from the
   * canvas, so the next person does not see it.
   * @return {!Promise<boolean>} False when the board could not be saved,
   *     and so signing out should not go ahead.
   */
  async beforeSignOut() {
    if (!this.boardId) return true;
    await this.flush();
    if (this.status === 'error') return false;
    await this.clear_();
    return true;
  }

  /**
   * @param {string} boardId
   * @param {string} name
   * @return {!Promise<void>}
   */
  async rename(boardId, name) {
    const clean = cleanBoardName(name);
    if (boardId === this.boardId) {
      // The open board's name is the one in the header: saved like any edit.
      this.site.boardName = clean;
      this.touch();
      await this.flush();
    } else {
      await this.boards.rename(this.uid, boardId, clean);
    }
  }

  /**
   * @param {string} boardId
   * @return {!Promise<void>}
   */
  async remove(boardId) {
    const uid = this.uid;
    if (boardId === this.boardId) {
      // Nothing of it is saved again: let a save in flight end, then drop it.
      this.window.clearTimeout(this.timer);
      this.dirty = false;
      await this.writing;
      await this.clear_();
    }
    await this.boards.remove(uid, boardId);
  }

  /** The canvas becomes an empty local drawing. */
  async clear_() {
    await this.replace_(() => {
      this.site.newDocument();
      this.site.boardName = DEFAULT_BOARD_NAME;
    });
    this.detach_();
  }

  /** The drawing stops being a saved board. */
  detach_() {
    this.window.clearTimeout(this.timer);
    this.boardId = null;
    this.isNew = false;
    this.saved = new Map();
    this.savedName = '';
    this.dirty = false;
    this.setStatus_('local');
    this.setAddress_();
  }

  /** Runs something that replaces the canvas, without it counting as edits. */
  async replace_(fn) {
    this.replacing = true;
    try {
      await fn();
    } finally {
      this.replacing = false;
    }
  }

  async write_() {
    const uid = this.uid;
    const boardId = this.boardId;
    if (!uid || !boardId || !this.dirty) return;
    this.dirty = false;
    this.setStatus_('saving');
    try {
      const current = await this.records_(uid);
      const {changed, removed} = diffRecords(this.saved, current);
      const name = this.site.boardName;
      const drawingChanged = changed.size > 0 || removed.length > 0;
      if (drawingChanged || this.isNew || name !== this.savedName) {
        const thumbnail = drawingChanged && await this.storeThumbnail_(uid, boardId);
        await this.boards.save(uid, boardId, {name, changed, removed, isNew: this.isNew, thumbnail});
      }
      this.saved = current;
      this.savedName = name;
      this.isNew = false;
      this.setStatus_(this.dirty ? 'unsaved' : 'saved');
    } catch (e) {
      console.warn('[boards] could not save', e);
      // Still to be saved: the next change, or Save, tries again.
      this.dirty = true;
      if (this.status !== 'error') this.site.toast(e.tooLarge ? 'An object is too large to save' : 'Could not save this board', 'error');
      this.setStatus_('error');
    }
  }

  /**
   * The canvas as records: each top-level object's JSON under its id, with
   * its images uploaded and named by hash.
   * @param {string} uid
   * @return {!Promise<!Map<string, string>>}
   */
  async records_(uid) {
    const records = new Map();
    for (const json of this.site.serializeObjects()) {
      const id = json.data && json.data.oid;
      if (!isId(id)) continue;
      await embedsToRefs(json, (dataUrl) => this.images.put(uid, dataUrl));
      const record = JSON.stringify(json);
      if (record.length > MAX_RECORD_LENGTH) throw Object.assign(new Error('A record is too long'), {tooLarge: true});
      records.set(id, record);
    }
    return records;
  }

  /** @return {!Promise<boolean>} Whether a thumbnail was stored. */
  async storeThumbnail_(uid, boardId) {
    try {
      const blob = await makeThumbnail(this.site);
      if (!blob) return false;
      await this.boards.putThumbnail(uid, boardId, blob);
      return true;
    } catch (e) {
      // A board without a picture is still a saved board.
      console.warn('[boards] could not store a thumbnail', e);
      return false;
    }
  }

  async onAuthChange_() {
    const uid = this.uid;
    if (uid === this.lastUid) return;
    this.lastUid = uid;
    // Signed out from somewhere else, or someone else signed in: the open
    // board can no longer be saved, and is not theirs to see.
    if (this.boardId) await this.clear_();
    if (!uid) return;
    if (this.wantsOpen) {
      const boardId = this.wantsOpen;
      this.wantsOpen = null;
      await this.open(boardId);
    } else if (this.wantsSave) {
      this.wantsSave = false;
      await this.save();
    }
  }

  setStatus_(status) {
    this.status = status;
    this.render_();
  }

  render_() {
    this.element.dataset.status = this.status;
    this.element.textContent = STATUS_TEXT[this.status];
  }

  /** Makes the address name the open board: /studio/{boardId}, or /studio/. */
  setAddress_() {
    const {pathname} = this.window.location;
    // Only where Studio is served as itself: the tests' page keeps its own.
    if (pathname !== '/studio/' && !boardIdFromPath(pathname)) return;
    const wanted = '/studio/' + (this.boardId || '');
    if (pathname !== wanted) this.window.history.replaceState(null, '', wanted);
  }
}
