// BoardList.mjs, the My boards dialog, in the real editor with a FakeAuth
// and a MockStore (research/studio/UI.md "My boards").

import { getSite, getDocument, resetBoards } from './host.mjs';
import * as sim from './sim.mjs';

let site, saver, store, list;

const dialog = () => getDocument().querySelector('.pcb-board-dialog');
const cards = () => [...dialog().querySelectorAll('.pcb-board-card')];
const names = () => cards().map(card => card.querySelector('.pcb-board-name').textContent);

async function saveBoard(name, time) {
  store.time = time;
  await site.newBoard();
  site.fabric.add(new site.Fabric.Rect({ left: 5, top: 5, width: 5, height: 5, fill: '#888888' }));
  site.boardName = name;
  await site.save();
  return saver.boardId;
}

async function openList() {
  await list.open();
  await sim.waitFor(() => dialog().open, { timeout: 2000 });
}

QUnit.module('boardList', {
  async beforeEach() {
    site = await resetBoards();
    saver = site.boardSaver;
    store = site.store;
    list = site.boardList;
    await list.close();
  },
  async afterEach() {
    await list.close();
    await resetBoards();
  },
});

QUnit.testWithAwait('signed out, it opens sign-in and not the list', async assert => {
  await list.open();
  await sim.waitFor(() => getDocument().querySelector('.pcb-sign-in-dialog').open, { timeout: 2000 });
  assert.notOk(dialog().open);
  await site.accountButton.modal.close();
});

QUnit.testWithAwait('with no boards, it says so', async assert => {
  site.auth.become();
  await openList();
  assert.strictEqual(cards().length, 0);
  assert.true(dialog().querySelector('.pcb-board-message').textContent.startsWith('No boards yet'));
});

QUnit.testWithAwait('it lists the boards, the last saved first, with their thumbnails', async assert => {
  site.auth.become();
  await saveBoard('Older', 1000);
  const recent = await saveBoard('Newer', 9000);
  await openList();
  assert.deepEqual(names(), ['Newer', 'Older']);
  assert.true(cards()[0].classList.contains('is-open'), 'the open one is marked');
  assert.strictEqual(cards()[0].dataset.boardId, recent);
  await sim.waitFor(() => cards().every(card => !card.querySelector('img').hidden), { timeout: 2000 });
  assert.true(cards()[0].querySelector('img').src.startsWith('data:image/png'));
});

QUnit.testWithAwait('clicking a board opens it and closes the dialog', async assert => {
  site.auth.become();
  const first = await saveBoard('First', 1000);
  await saveBoard('Second', 2000);
  await openList();
  cards().find(card => card.dataset.boardId === first).querySelector('.pcb-board-open').click();
  await sim.waitFor(() => saver.boardId === first, { timeout: 2000 });
  assert.strictEqual(site.boardName, 'First');
  await sim.waitFor(() => !dialog().open, { timeout: 2000 });
  assert.notOk(dialog().open);
});

QUnit.testWithAwait('a board is renamed in place', async assert => {
  site.auth.become();
  const other = await saveBoard('Other', 1000);
  await saveBoard('Open one', 2000);
  await openList();
  const card = cards().find(c => c.dataset.boardId === other);
  card.querySelector('.pcb-board-action[title="Rename"]').click();
  const input = card.querySelector('.pcb-board-rename input');
  assert.strictEqual(input.value, 'Other');
  input.value = 'Other, renamed';
  card.querySelector('.pcb-board-rename').dispatchEvent(new Event('submit', { cancelable: true }));
  await sim.waitFor(() => names().includes('Other, renamed'), { timeout: 2000 });
  assert.strictEqual(store.tree.boards.u1[other].name, 'Other, renamed');
  assert.strictEqual(site.boardName, 'Open one', 'the open board keeps its own name');
});

QUnit.testWithAwait('renaming the open board changes the header too', async assert => {
  site.auth.become();
  const open = await saveBoard('Open one', 2000);
  await openList();
  cards()[0].querySelector('.pcb-board-action[title="Rename"]').click();
  cards()[0].querySelector('.pcb-board-rename input').value = 'New name';
  cards()[0].querySelector('.pcb-board-rename').dispatchEvent(new Event('submit', { cancelable: true }));
  await sim.waitFor(() => names().includes('New name'), { timeout: 2000 });
  assert.strictEqual(site.boardName, 'New name');
  assert.strictEqual(store.tree.boards.u1[open].name, 'New name');
});

QUnit.testWithAwait('Delete asks first, then deletes', async assert => {
  site.auth.become();
  const doomed = await saveBoard('Doomed', 1000);
  await saveBoard('Kept', 2000);
  await openList();
  const button = () => cards().find(c => c.dataset.boardId === doomed).querySelector('.pcb-board-action.danger');
  button().click();
  assert.strictEqual(button().textContent, 'Delete?');
  assert.ok(store.tree.boards.u1[doomed], 'not yet');
  button().click();
  await sim.waitFor(() => cards().length === 1, { timeout: 2000 });
  assert.deepEqual(names(), ['Kept']);
  assert.strictEqual(store.tree.boards.u1[doomed], undefined);
  assert.strictEqual(store.tree.boardObjects.u1[doomed], undefined);
  assert.false(store.blobs.has('thumbnails/u1/' + doomed));
});

QUnit.testWithAwait('a board\'s name is shown as text', async assert => {
  site.auth.become();
  const hostile = '<img src=x onerror="window.__pwned = true">';
  await saveBoard(hostile, 1000);
  await openList();
  assert.deepEqual(names(), [hostile]);
  assert.strictEqual(dialog().querySelectorAll('.pcb-board-name img').length, 0);
  assert.notOk(getDocument().defaultView.__pwned);
});

QUnit.testWithAwait('a list that cannot be read says so', async assert => {
  site.auth.become();
  store.failNext('get');
  await openList();
  assert.true(dialog().querySelector('.pcb-board-message').textContent.startsWith('Could not load'));
});

QUnit.testWithAwait('File ▸ Open and the account menu both lead here', async assert => {
  site.auth.become();
  site.openBoards();
  await sim.waitFor(() => dialog().open, { timeout: 2000 });
  await list.close();
  await sim.waitFor(() => !dialog().open, { timeout: 2000 });
  const menu = getDocument().querySelector('#accountMenu sl-menu');
  menu.dispatchEvent(new CustomEvent('sl-select', { detail: { item: getDocument().getElementById('btnMyBoards') } }));
  await sim.waitFor(() => dialog().open, { timeout: 2000 });
  assert.true(dialog().open);
});
