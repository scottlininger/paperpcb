// Phase 4: Inspector param form + Component.reconfigure + mm/in input.
// Drives the real Inspector DOM inside the iframe and the real reconfigure
// (undoable redraw). No Component import — assert via entity.constructor.kind.

import { getSite, getDocument, getWindow, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

async function select(site, id, params) {
  const inst = await site.componentLibrary.instantiate(id, params);
  site.fabric.add(inst.shape);
  site.fabric.setActiveObject(inst.shape);
  site.inspector.onSelectionChanged(site.fabric.getActiveObjects());
  return inst;
}

function field(key) {
  return getDocument().querySelector(`#pcb-inspector [data-param="${key}"]`);
}

async function commit(el, value) {
  if (value !== undefined) el.value = value;
  el.dispatchEvent(new (getWindow().CustomEvent)('sl-change', { bubbles: true }));
}

QUnit.module('componentConfig', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('selecting a component renders a param form', async assert => {
  const site = getSite();
  await select(site, 'res-0603');
  assert.ok(field('value'), 'text param control rendered');
  assert.ok(field('qty'), 'integer param control rendered');
  assert.strictEqual(field('value').value, '10k', 'shows current value');
  assert.strictEqual(field('value').dataset.kind, 'text', 'text kind');
  assert.strictEqual(field('qty').getAttribute('type'), 'number',
    'integer renders a number input');
});

QUnit.testWithAwait('editing a text param redraws the label and is undoable', async assert => {
  const site = getSite();
  const comp = await select(site, 'res-0603');

  await commit(field('value'), '4k7');
  await sim.waitFor(() => comp.data.params.value === '4k7',
    { timeout: 1500, label: 'reconfigure' });

  let label = comp.shape.getObjects().find(o => o.data?.kind === 'text');
  assert.strictEqual(label.text, '4k7', 'label re-interpolated');
  assert.true(site.commandStack.canUndo(), 'reconfigure pushed a command');

  site.commandStack.undo();
  assert.strictEqual(comp.data.params.value, '10k', 'undo restored param');
  label = comp.shape.getObjects().find(o => o.data?.kind === 'text');
  assert.strictEqual(label.text, '10k', 'undo restored the label geometry');
});

QUnit.testWithAwait('mm/in length input drives builder geometry', async assert => {
  const site = getSite();
  const comp = await select(site, 'screw-post');
  const startId = comp.data.instanceId;

  await commit(field('outerDiameter'), '10mm');
  await sim.waitFor(() => Math.abs(comp.data.params.outerDiameter - 10) < 1e-6,
    { timeout: 1500, label: '10mm' });
  QUnit.almostEqual(assert, comp.shape.width * comp.shape.scaleX, 10,
    'geometry rebuilt at 10mm', { tolerance: 0.5 });

  await commit(field('outerDiameter'), '0.5in');
  await sim.waitFor(() => Math.abs(comp.data.params.outerDiameter - 12.7) < 1e-6,
    { timeout: 1500, label: '0.5in' });
  QUnit.almostEqual(assert, comp.shape.width * comp.shape.scaleX, 12.7,
    '0.5in parsed to 12.7mm geometry', { tolerance: 0.5 });

  assert.strictEqual(comp.data.instanceId, startId,
    'instanceId stable across reconfigure (bonds survive)');
});

QUnit.testWithAwait('invalid length reverts to the stored value', async assert => {
  const site = getSite();
  const comp = await select(site, 'screw-post');
  const el = field('outerDiameter');
  await commit(el, 'banana');
  await sim.sleep(150);
  assert.strictEqual(comp.data.params.outerDiameter, 6, 'param unchanged');
  assert.strictEqual(el.value, '6.00mm', 'field reverted to stored value');
});

QUnit.testWithAwait('length field formats in the active display unit', async assert => {
  const site = getSite();
  site.setDisplayUnit('in');
  await select(site, 'screw-post');
  assert.ok(/in$/.test(field('outerDiameter').value),
    'value shown in inches when displayUnit is in');
  site.setDisplayUnit('mm');
});

QUnit.testWithAwait('boolean + enum params render and persist', async assert => {
  const site = getSite();
  const comp = await select(site, 'screw-post');

  const sw = field('threaded');
  assert.strictEqual(sw.tagName.toLowerCase(), 'sl-switch', 'boolean → sl-switch');
  sw.checked = false;
  await commit(sw);
  await sim.waitFor(() => comp.data.params.threaded === false,
    { timeout: 1500, label: 'boolean' });
  assert.strictEqual(comp.data.params.threaded, false, 'boolean persisted');

  const sel = field('finish');
  assert.strictEqual(sel.tagName.toLowerCase(), 'sl-select', 'enum → sl-select');
  await commit(sel, 'silver');
  await sim.waitFor(() => comp.data.params.finish === 'silver',
    { timeout: 1500, label: 'enum' });
  assert.strictEqual(comp.data.params.finish, 'silver', 'enum persisted');
});
