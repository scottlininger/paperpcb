/**
 * @fileoverview Find a part: a dialog that searches KiCad's footprint
 * library, shows a footprint, and adds it to the parts in the sidebar or
 * places it on the board (research/studio/KICAD.md "The prototype"). A
 * research spike: the library's files are built locally by
 * scripts/kicad/build.mjs and are not in the repository.
 */
import Modal from './Modal.mjs';
import {footprintSvg, footprintToDef, measureFootprint} from './kicadfootprint.mjs';
import {FIELD, KINDS, prepareIndex, searchParts} from './partsearch.mjs';
import {isImageDataUrl} from './text.mjs';
import {formatLength} from './units.mjs';

/** How many results are listed. */
const LIMIT = 150;

/** The gaps the filter offers, in millimetres. Guesses, to be tuned on a real cutter. */
const GAPS = [[0, 'Any spacing'], [0.4, 'Pads 0.4 mm apart or more'], [0.8, 'Pads 0.8 mm apart or more'], [1.5, 'Pads 1.5 mm apart or more']];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export default class PartFinder {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.site The editor.
   * @param {function(string): !Promise<!Object>=} settings.load Reads a
   *     JSON file of the built library by its path; tests pass a stand-in.
   */
  constructor(settings) {
    this.site = settings.site;
    this.base = new URL('../kicad/', import.meta.url);
    this.load = settings.load || (async (path) => {
      const response = await fetch(new URL(path, this.base));
      if (!response.ok) throw new Error(path + ': ' + response.status);
      return response.json();
    });
    this.index = null;
    /** Each library's footprints, once fetched. */
    this.libraries = new Map();
    /** The position in the index of the part being looked at. */
    this.selected = null;
    /** Counts what was asked for, so a slow answer never draws over a newer one. */
    this.round = 0;

    this.modal = new Modal({site: this.site, label: 'Find a part'});
    this.modal._dialog.classList.add('pcb-part-finder-dialog');
    this.modal.setContent(this.build_());
  }

  /** @return {!Promise<void>} */
  async open() {
    await this.modal.open();
    this.query.focus();
    if (this.index) return;
    this.status.textContent = 'Loading the library…';
    try {
      this.index = prepareIndex(await this.load('index.json'));
    } catch (e) {
      console.warn('[parts] no library', e);
      this.list.replaceChildren();
      this.status.textContent = 'The KiCad library is not built on this machine. Run: node scripts/kicad/fetch.mjs, then node scripts/kicad/build.mjs';
      return;
    }
    this.source.textContent = `KiCad footprint library ${this.index.release}, CC-BY-SA 4.0`;
    this.search();
  }

  close() {
    return this.modal.close();
  }

  /** Lists the parts that match what is in the fields. */
  search() {
    if (!this.index) return;
    const what = {query: this.query.value, kind: this.kind.value, minGap: Number(this.gap.value)};
    const {total, results} = searchParts(this.index, what, LIMIT);
    this.status.textContent = total > results.length
      ? `${total.toLocaleString()} parts, the first ${results.length} shown`
      : `${total.toLocaleString()} ${total === 1 ? 'part' : 'parts'}`;
    this.list.replaceChildren(...results.map((position) => this.row_(position)));
    if (results.length && !results.includes(this.selected)) this.select(results[0]);
    if (!results.length) this.showNothing_();
  }

  /**
   * Shows one part on the right.
   * @param {number} position Its place in the index.
   * @return {!Promise<void>}
   */
  async select(position) {
    const round = ++this.round;
    this.selected = position;
    for (const row of this.list.children) row.classList.toggle('is-selected', Number(row.dataset.position) === position);
    const part = this.index.parts[position];
    const library = this.index.libraries[part[FIELD.library]];
    // Text from the library's files: set as text, never as markup.
    this.name.textContent = part[FIELD.name];
    this.where.textContent = library;
    this.descr.textContent = part[FIELD.descr];
    this.facts.replaceChildren();
    this.picture.hidden = true;
    this.add.disabled = this.place.disabled = true;
    let footprint;
    try {
      footprint = await this.footprint_(library, part[FIELD.name]);
    } catch (e) {
      console.warn('[parts] could not load', library, e);
      if (round === this.round) this.descr.textContent = 'Could not load this part.';
      return;
    }
    if (round !== this.round) return;
    this.footprint = footprint;
    const {svg} = footprintSvg(footprint);
    const address = 'data:image/svg+xml;base64,' + btoa(svg);
    if (isImageDataUrl(address)) {
      this.picture.src = address;
      this.picture.hidden = false;
    }
    const m = measureFootprint(footprint);
    const unit = this.site.displayUnit;
    const fact = (label, value) => {
      const row = el('div', 'pcb-part-fact');
      row.append(el('span', 'pcb-part-fact-label', label), el('span', null, value));
      return row;
    };
    this.facts.replaceChildren(
      fact('Kind', KINDS[part[FIELD.kind]] || ''),
      fact('Pads', String(m.pads) + (m.holes ? `, ${m.holes} drilled` : '')),
      fact('Size', `${formatLength(m.w, unit)} × ${formatLength(m.h, unit)}`),
      fact('Narrowest pad', m.minPad === null ? 'none' : formatLength(m.minPad, unit)),
      fact('Closest pads', m.minGap === null ? 'only one' : m.minGap <= 0 ? 'touching' : formatLength(m.minGap, unit) + ' apart'),
    );
    this.add.disabled = this.place.disabled = false;
  }

  /**
   * Adds the part being looked at to the sidebar's Custom parts.
   * @return {?Object} Its entry in the library, or null with none selected.
   */
  addSelected() {
    if (this.selected === null || !this.footprint) return null;
    const part = this.index.parts[this.selected];
    const library = this.index.libraries[part[FIELD.library]];
    const id = 'kicad-' + (library + '-' + part[FIELD.name]).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const def = footprintToDef(this.footprint, {id, toBase64: (text) => btoa(text)});
    def.meta = library;
    const entry = {id, name: def.name, meta: def.meta, icon: def.icon, category: def.category, def};
    this.site.componentLibrary.addCustom(entry);
    this.site.refreshComponentCatalog();
    return entry;
  }

  /** Adds the part to the sidebar and says so. */
  addToParts() {
    const entry = this.addSelected();
    if (entry) this.site.toast(`${entry.name} is in your Custom parts`, 'memory');
  }

  /**
   * Adds the part and places one in the middle of the view, undoably.
   * @return {!Promise<void>}
   */
  async placeOnBoard() {
    const entry = this.addSelected();
    if (!entry) return;
    const canvas = this.site.fabric;
    const instance = await this.site.componentLibrary.instantiate(entry.id);
    const centre = canvas.getVpCenter();
    instance.placeOriginAt(this.site.snapPoint(centre.x, centre.y));
    const shape = instance.shape;
    shape.setCoords();
    canvas.add(shape);
    this.site.commandStack.push({
      label: 'Add Component',
      do: () => {
        if (!canvas.contains(shape)) canvas.add(shape);
        canvas.requestRenderAll();
      },
      undo: () => {
        canvas.remove(shape);
        canvas.requestRenderAll();
      },
    });
    this.site.setTool('select');
    canvas.setActiveObject(shape);
    canvas.requestRenderAll();
    await this.close();
  }

  async footprint_(library, name) {
    if (!this.libraries.has(library)) this.libraries.set(library, this.load('lib/' + library + '.json'));
    const footprints = await this.libraries.get(library);
    const footprint = footprints[name];
    if (!footprint) throw new Error('No such footprint: ' + name);
    return footprint;
  }

  showNothing_() {
    this.round++;
    this.selected = null;
    this.footprint = null;
    this.name.textContent = 'Nothing matches';
    this.where.textContent = '';
    this.descr.textContent = 'Try fewer words, or a looser spacing.';
    this.facts.replaceChildren();
    this.picture.hidden = true;
    this.add.disabled = this.place.disabled = true;
  }

  row_(position) {
    const part = this.index.parts[position];
    const row = el('button', 'pcb-part-row');
    row.type = 'button';
    row.dataset.position = String(position);
    row.append(
      el('span', 'pcb-part-row-name', part[FIELD.name]),
      el('span', 'pcb-part-row-meta', `${this.index.libraries[part[FIELD.library]]} · ${part[FIELD.pads]} ${part[FIELD.pads] === 1 ? 'pad' : 'pads'}`));
    row.addEventListener('click', () => this.select(position));
    row.addEventListener('dblclick', () => this.placeOnBoard());
    return row;
  }

  build_() {
    const root = el('div', 'pcb-part-finder');

    const left = el('div', 'pcb-part-finder-search');
    this.query = el('input', 'pcb-part-query');
    this.query.type = 'search';
    this.query.placeholder = 'Search 15,000 KiCad footprints: "sot-23", "pin header 1x04", "usb c"';
    this.query.autocomplete = 'off';
    this.query.spellcheck = false;
    this.query.setAttribute('aria-label', 'Search parts');
    this.query.addEventListener('input', () => this.search());

    const filters = el('div', 'pcb-part-filters');
    this.kind = el('select', 'pcb-part-filter');
    this.kind.setAttribute('aria-label', 'Kind of part');
    for (const [value, label] of [['', 'Any kind'], ['t', 'Through-hole'], ['s', 'Surface mount']]) {
      const option = el('option', null, label);
      option.value = value;
      this.kind.append(option);
    }
    this.gap = el('select', 'pcb-part-filter');
    this.gap.setAttribute('aria-label', 'Spacing between pads');
    for (const [value, label] of GAPS) {
      const option = el('option', null, label);
      option.value = String(value);
      this.gap.append(option);
    }
    this.kind.addEventListener('change', () => this.search());
    this.gap.addEventListener('change', () => this.search());
    filters.append(this.kind, this.gap);

    this.status = el('p', 'pcb-part-status');
    this.status.setAttribute('role', 'status');
    this.list = el('div', 'pcb-part-list');
    left.append(this.query, filters, this.status, this.list);

    const right = el('div', 'pcb-part-detail');
    const frame = el('div', 'pcb-part-picture');
    this.picture = el('img');
    this.picture.alt = '';
    this.picture.hidden = true;
    frame.append(this.picture);
    this.name = el('h3', 'pcb-part-name');
    this.where = el('p', 'pcb-part-where');
    this.descr = el('p', 'pcb-part-descr');
    this.facts = el('div', 'pcb-part-facts');
    const actions = el('div', 'pcb-part-actions');
    this.place = el('button', 'pcb-sign-in-button primary', 'Place on the board');
    this.add = el('button', 'pcb-sign-in-button', 'Add to my parts');
    this.place.type = this.add.type = 'button';
    this.place.disabled = this.add.disabled = true;
    this.place.addEventListener('click', () => this.placeOnBoard());
    this.add.addEventListener('click', () => this.addToParts());
    actions.append(this.place, this.add);
    this.source = el('p', 'pcb-part-source');
    right.append(frame, this.name, this.where, this.descr, this.facts, actions, this.source);

    root.append(left, right);
    return root;
  }
}
