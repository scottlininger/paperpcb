// partsearch.mjs, and PartFinder.mjs in the real editor with a small
// stand-in for the built library (research/studio/KICAD.md "The prototype").

import { getSite, getDocument, resetSite } from './host.mjs';
import * as sim from './sim.mjs';
import { prepareIndex, searchParts } from '../mjs/partsearch.mjs';
import { readFootprint } from '../mjs/kicadfootprint.mjs';
import { SOT23 } from './kicadFootprintTests.mjs';

const HOSTILE = '<img src=x onerror="window.__pwned = true">';

function makeIndex() {
  return {
    release: 'test', libraries: ['Package_TO_SOT_SMD', 'Connector_PinHeader_2.54mm', 'Package_DFN_QFN'],
    parts: [
      [0, 'SOT-23', 'SOT, 3 Pin, JEDEC TO-236', 'SOT TO_SOT_SMD', 3, 's', 3.75, 3.2, 0.8],
      [0, 'SOT-23-5', 'SOT, 5 Pin', 'SOT', 5, 's', 3.75, 3.2, 0.35],
      [1, 'PinHeader_1x04_P2.54mm_Vertical', 'Through hole straight pin header, 1x04, 2.54mm pitch', 'Through hole pin header THT 1x04', 4, 't', 1.8, 9.4, 0.84],
      [2, 'QFN-16-1EP_3x3mm_P0.5mm', 'QFN, 16 Pin', 'QFN NoLead', 17, 's', 3.3, 3.3, 0.2],
      [2, 'OnePad', HOSTILE, 'test', 1, 's', 1, 1, null],
    ],
  };
}

QUnit.module('partsearch');

QUnit.test('every word must be somewhere in the part', assert => {
  const index = prepareIndex(makeIndex());
  const names = (what) => searchParts(index, what).results.map(i => index.parts[i][1]);
  assert.deepEqual(names({ query: 'sot' }), ['SOT-23', 'SOT-23-5'], 'the simpler part first');
  assert.deepEqual(names({ query: 'header 1x04' }), ['PinHeader_1x04_P2.54mm_Vertical']);
  assert.deepEqual(names({ query: 'jedec' }), ['SOT-23'], 'found by its description');
  assert.deepEqual(names({ query: 'pinheader_2.54' }), ['PinHeader_1x04_P2.54mm_Vertical'], 'or by its library');
  assert.deepEqual(names({ query: 'SOT qfn' }), [], 'not by half the words');
  assert.strictEqual(names({}).length, 5, 'no words: everything');
});

QUnit.test('the filters narrow it: kind, spacing, and how many pads', assert => {
  const index = prepareIndex(makeIndex());
  const names = (what) => searchParts(index, what).results.map(i => index.parts[i][1]);
  assert.deepEqual(names({ kind: 't' }), ['PinHeader_1x04_P2.54mm_Vertical']);
  assert.deepEqual(names({ minGap: 0.8 }).sort(), ['OnePad', 'PinHeader_1x04_P2.54mm_Vertical', 'SOT-23'], 'a part with one pad has no gap to be too small');
  assert.deepEqual(names({ maxPads: 3 }).sort(), ['OnePad', 'SOT-23']);
  const limited = searchParts(index, {}, 2);
  assert.strictEqual(limited.total, 5);
  assert.strictEqual(limited.results.length, 2);
});

let site, finder;
const dialog = () => getDocument().querySelector('.pcb-part-finder-dialog');
const rows = () => [...dialog().querySelectorAll('.pcb-part-row')];

QUnit.module('partFinder', {
  async beforeEach() {
    site = resetSite();
    finder = site.partFinder;
    await finder.close();
    finder.index = null;
    finder.selected = null;
    finder.libraries.clear();
    finder.list.replaceChildren();
    finder.query.value = '';
    finder.kind.value = '';
    finder.gap.value = '0';
    finder.load = async (path) => {
      if (path === 'index.json') return makeIndex();
      const footprint = JSON.parse(JSON.stringify(readFootprint(SOT23)));
      return { 'SOT-23': footprint, 'SOT-23-5': footprint, OnePad: footprint };
    };
    site.componentLibrary._custom = [];
    site.refreshComponentCatalog();
  },
  async afterEach() {
    await finder.close();
  },
});

async function openFinder() {
  await finder.open();
  await sim.waitFor(() => dialog().open && !finder.add.disabled, { timeout: 2000 });
}

QUnit.testWithAwait('it opens with the library listed and the first part shown', async assert => {
  await openFinder();
  assert.strictEqual(rows().length, 5);
  assert.strictEqual(finder.status.textContent, '5 parts');
  assert.strictEqual(finder.name.textContent, 'OnePad', 'the simplest part first');
  assert.true(finder.picture.src.startsWith('data:image/svg+xml;base64,'));
  assert.true(finder.source.textContent.includes('CC-BY-SA'), 'and says where the parts are from');
});

QUnit.testWithAwait('typing narrows the list, and a click shows a part', async assert => {
  await openFinder();
  finder.query.value = 'sot';
  finder.query.dispatchEvent(new Event('input'));
  assert.deepEqual(rows().map(r => r.querySelector('.pcb-part-row-name').textContent), ['SOT-23', 'SOT-23-5']);
  rows()[1].click();
  await sim.waitFor(() => finder.name.textContent === 'SOT-23-5' && !finder.add.disabled, { timeout: 2000 });
  assert.true(rows()[1].classList.contains('is-selected'));
  assert.strictEqual(finder.where.textContent, 'Package_TO_SOT_SMD');
  const facts = [...finder.facts.children].map(row => row.textContent);
  assert.true(facts.some(f => f.startsWith('Pads3')), facts.join(' | '));
  assert.true(facts.some(f => f.startsWith('Closest pads') && f.includes('0.8')), 'measured from the footprint itself');
});

QUnit.testWithAwait('the spacing filter leaves out what a cutter cannot make', async assert => {
  await openFinder();
  finder.gap.value = '0.8';
  finder.gap.dispatchEvent(new Event('change'));
  assert.deepEqual(rows().map(r => r.querySelector('.pcb-part-row-name').textContent).sort(), ['OnePad', 'PinHeader_1x04_P2.54mm_Vertical', 'SOT-23']);
  finder.query.value = 'nothing at all';
  finder.query.dispatchEvent(new Event('input'));
  assert.strictEqual(rows().length, 0);
  assert.strictEqual(finder.name.textContent, 'Nothing matches');
  assert.true(finder.add.disabled);
});

QUnit.testWithAwait('Add to my parts puts the part under Custom', async assert => {
  await openFinder();
  finder.query.value = 'sot-23';
  finder.query.dispatchEvent(new Event('input'));
  await sim.waitFor(() => finder.name.textContent === 'SOT-23' && !finder.add.disabled, { timeout: 2000 });
  finder.add.click();
  const custom = site.componentLibrary.list().filter(e => e.category === 'custom');
  assert.deepEqual(custom.map(e => [e.name, e.meta]), [['SOT-23', 'Package_TO_SOT_SMD']]);
  finder.add.click();
  assert.strictEqual(site.componentLibrary.list().filter(e => e.category === 'custom').length, 1, 'once, however often it is added');
  assert.true(dialog().open, 'and the dialog stays for the next one');
});

QUnit.testWithAwait('Place on the board puts a real part on the canvas, undoably', async assert => {
  await openFinder();
  finder.query.value = 'sot-23';
  finder.query.dispatchEvent(new Event('input'));
  await sim.waitFor(() => finder.name.textContent === 'SOT-23' && !finder.place.disabled, { timeout: 2000 });
  await finder.placeOnBoard();
  const [shape] = site.fabric.getObjects();
  assert.strictEqual(shape.data.kind, 'component');
  assert.strictEqual(shape.getObjects().filter(o => o.data?.kind === 'pin').length, 3, 'with a pin per pad');
  assert.strictEqual(site.fabric.getActiveObject(), shape, 'selected');
  await sim.waitFor(() => !dialog().open, { timeout: 2000 });
  site.commandStack.undo();
  assert.strictEqual(site.fabric.getObjects().length, 0);
  site.commandStack.redo();
  assert.strictEqual(site.fabric.getObjects().length, 1);
});

QUnit.testWithAwait('text from the library is shown as text', async assert => {
  await openFinder();
  assert.strictEqual(finder.descr.textContent, HOSTILE);
  assert.strictEqual(dialog().querySelectorAll('.pcb-part-descr img').length, 0);
  assert.notOk(getDocument().defaultView.__pwned);
});

QUnit.testWithAwait('with no library built, it says how to build one', async assert => {
  finder.load = async () => { throw new Error('404'); };
  await finder.open();
  await sim.waitFor(() => finder.status.textContent.includes('not built'), { timeout: 2000 });
  assert.true(finder.status.textContent.includes('scripts/kicad/build.mjs'));
  assert.strictEqual(rows().length, 0);
});
