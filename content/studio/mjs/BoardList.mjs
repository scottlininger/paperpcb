/**
 * @fileoverview My boards: the dialog that lists a person's saved boards,
 * each with its thumbnail, to open, rename or delete
 * (research/studio/UI.md "My boards"). It draws from what the database
 * holds: after a rename or a delete it reads the list again.
 */
import Modal from './Modal.mjs';
import {MAX_BOARD_NAME_LENGTH} from './Boards.mjs';
import {isImageDataUrl} from './text.mjs';

export default class BoardList {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.site The editor.
   * @param {!Object} settings.saver The BoardSaver.
   */
  constructor(settings) {
    this.site = settings.site;
    this.saver = settings.saver;
    this.modal = new Modal({site: this.site, label: 'My boards'});
    this.modal._dialog.classList.add('pcb-board-dialog');
    this.element = document.createElement('div');
    this.element.className = 'pcb-board-list';
    this.modal.setContent(this.element);
    /** Counts refreshes, so a slow one never draws over a newer one. */
    this.round = 0;
  }

  /**
   * Opens the dialog, or sign-in when nobody is signed in.
   * @return {!Promise<void>}
   */
  async open() {
    if (!this.saver.uid) {
      this.site.accountButton.openSignIn();
      return;
    }
    this.message_('Loading…');
    await this.modal.open();
    await this.refresh();
  }

  close() {
    return this.modal.close();
  }

  /**
   * Reads the list and draws it.
   * @return {!Promise<void>}
   */
  async refresh() {
    const round = ++this.round;
    const uid = this.saver.uid;
    if (!uid) return;
    let boards;
    try {
      boards = await this.saver.boards.list(uid);
    } catch (e) {
      console.warn('[boards] could not list', e);
      if (round === this.round) this.message_('Could not load your boards. Close this and try again.');
      return;
    }
    if (round !== this.round) return;
    if (!boards.length) {
      this.message_('No boards yet. File ▸ Save keeps the one you are drawing.');
      return;
    }
    this.element.replaceChildren(...boards.map((board) => this.card_(board, uid, round)));
  }

  message_(text) {
    const p = document.createElement('p');
    p.className = 'pcb-board-message';
    p.textContent = text;
    this.element.replaceChildren(p);
  }

  card_(board, uid, round) {
    const card = document.createElement('article');
    card.className = 'pcb-board-card';
    card.dataset.boardId = board.id;
    if (board.id === this.saver.boardId) card.classList.add('is-open');

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'pcb-board-open';
    const picture = document.createElement('img');
    picture.className = 'pcb-board-thumbnail';
    picture.alt = '';
    picture.hidden = true;
    // A board's name is the person's own text: textContent, never markup.
    const name = document.createElement('span');
    name.className = 'pcb-board-name';
    name.textContent = board.name;
    const when = document.createElement('span');
    when.className = 'pcb-board-when';
    when.textContent = board.updatedAt ? 'Saved ' + new Date(board.updatedAt).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'}) : '';
    open.append(picture, name, when);
    open.addEventListener('click', () => this.openBoard_(board.id));

    const actions = document.createElement('div');
    actions.className = 'pcb-board-actions';
    const rename = this.action_('Rename', 'edit', () => this.startRename_(card, board));
    const remove = this.action_('Delete', 'delete', () => this.confirmDelete_(remove, board));
    remove.classList.add('danger');
    actions.append(rename, remove);

    card.append(open, actions);
    if (board.thumbnail) this.loadThumbnail_(picture, uid, board.id, round);
    return card;
  }

  action_(label, icon, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pcb-board-action';
    button.title = label;
    button.setAttribute('aria-label', label);
    const glyph = document.createElement('sl-icon');
    glyph.name = icon;
    button.append(glyph);
    button.addEventListener('click', onClick);
    return button;
  }

  async loadThumbnail_(picture, uid, boardId, round) {
    try {
      const dataUrl = await this.saver.boards.thumbnail(uid, boardId);
      // Only ever an embedded image (research/studio/SECURITY.md "Image
      // addresses").
      if (round !== this.round || !isImageDataUrl(dataUrl)) return;
      picture.src = dataUrl;
      picture.hidden = false;
    } catch (e) {
      console.warn('[boards] could not load a thumbnail', e);
    }
  }

  async openBoard_(boardId) {
    await this.close();
    if (boardId !== this.saver.boardId) await this.saver.open(boardId);
  }

  /** Swaps the card's name for a field; Enter keeps it, Escape leaves it. */
  startRename_(card, board) {
    if (card.querySelector('.pcb-board-rename')) return;
    const form = document.createElement('form');
    form.className = 'pcb-board-rename';
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'boardName';
    input.value = board.name;
    input.maxLength = MAX_BOARD_NAME_LENGTH;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'Board name');
    form.append(input);
    let done = false;
    const finish = async (keep) => {
      if (done) return;
      done = true;
      if (keep && input.value.trim() && input.value.trim() !== board.name) {
        try {
          await this.saver.rename(board.id, input.value);
        } catch (e) {
          console.warn('[boards] could not rename', e);
          this.site.toast('Could not rename that board', 'error');
        }
      }
      await this.refresh();
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      finish(true);
    });
    input.addEventListener('keydown', (e) => {
      // Not the dialog's Escape: only the rename ends.
      if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    card.querySelector('.pcb-board-actions').before(form);
    input.focus();
    input.select();
  }

  /** The first click asks; the second, on the same button, deletes. */
  async confirmDelete_(button, board) {
    if (!button.classList.contains('is-confirming')) {
      button.classList.add('is-confirming');
      button.replaceChildren('Delete?');
      button.addEventListener('blur', () => this.refresh(), {once: true});
      return;
    }
    try {
      await this.saver.remove(board.id);
    } catch (e) {
      console.warn('[boards] could not delete', e);
      this.site.toast('Could not delete that board', 'error');
    }
    await this.refresh();
  }
}
