// A part's name, meta, icon, labels and values can come from a file. They
// reach the page as text, never as markup
// (research/studio/SECURITY.md "User content").

import { getSite, getDocument, getWindow, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

const HOSTILE = '<img src=x onerror="window.__pwned = true"><b>bold</b>';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function hostileDef() {
  return {
    name: HOSTILE, meta: HOSTILE, rotationSnap: 90,
    image: { embed: PNG, w: 2, h: 2 },
    pins: [{ key: '1', x: 0, y: 0, d: 1 }],
    labels: [],
    params: [
      { key: 'value', type: 'text', default: HOSTILE, label: HOSTILE },
      { key: 'pick', type: 'enum', default: 'a', label: 'Pick',
        options: [{ value: 'a', label: HOSTILE }, { value: '"><b>', label: 'b' }] },
    ],
  };
}

QUnit.module('userContent', {
  beforeEach() {
    resetSite();
    delete getWindow().__pwned;
  },
  afterEach() {
    const site = getSite();
    site.componentLibrary._custom = [];
    site.componentLibrary._defs.delete('hostile');
    site.refreshComponentCatalog();
  },
});

QUnit.testWithAwait('a hostile part name is shown as text in the parts list', async assert => {
  const site = getSite();
  const doc = getDocument();
  site.componentLibrary.addCustom({
    id: 'hostile', name: HOSTILE, meta: HOSTILE, category: 'custom',
    icon: '../../../gh/someone/repo/evil', def: hostileDef(),
  });
  site.refreshComponentCatalog();
  await sim.ticks(2);

  const cards = [...doc.querySelectorAll('#componentList .pcb-component-card')];
  const card = cards.find(c => c.querySelector('.pcb-component-name').textContent === HOSTILE);
  assert.ok(card, 'the name is there, character for character');
  assert.strictEqual(card.querySelector('.pcb-component-meta').textContent, HOSTILE, 'and the meta');
  assert.strictEqual(card.querySelectorAll('img, b').length, 0, 'no element came from the name');
  assert.strictEqual(card.querySelector('sl-icon').name, 'circle', 'an icon name that is not one falls back');
  assert.notOk(doc.defaultView.__pwned, 'nothing ran');
});

QUnit.testWithAwait('a hostile part is shown as text in the Inspector', async assert => {
  const site = getSite();
  const doc = getDocument();
  site.componentLibrary.addCustom({
    id: 'hostile', name: HOSTILE, meta: 'x', category: 'custom', icon: 'memory', def: hostileDef(),
  });
  const part = await site.componentLibrary.instantiate('hostile', {});
  site.fabric.add(part.shape);
  site.fabric.setActiveObject(part.shape);
  site.inspector.onSelectionChanged(site.fabric.getActiveObjects());
  await sim.ticks(2);

  const host = doc.getElementById('inspector');
  assert.strictEqual(host.querySelector('.pcb-inspector-title').textContent, HOSTILE, 'the title is the name');
  assert.strictEqual(host.querySelector('.pcb-param-label').textContent, HOSTILE, 'the label too');
  assert.strictEqual(host.querySelector('[data-param="value"]').value, HOSTILE, 'the value is a value');
  const options = [...host.querySelectorAll('sl-option')];
  assert.strictEqual(options[0].textContent, HOSTILE, "an option's text is text");
  assert.strictEqual(options[1].value, '"><b>', "an option's value is a value");
  assert.strictEqual(host.querySelectorAll('img, b').length, 0, 'no element came from the part');
  assert.notOk(doc.defaultView.__pwned, 'nothing ran');
});
