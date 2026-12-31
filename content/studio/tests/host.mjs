// Accessors for the live editor running inside #editorFrame.
//
// Tests should never touch the iframe element directly — go through these
// helpers so the lookup logic lives in one place.

import { PX_PER_MM } from '../mjs/units.mjs';

const FRAME_ID = 'editorFrame';

export function getFrame() {
  const frame = document.getElementById(FRAME_ID);
  if (!frame) throw new Error('test host: #editorFrame is missing');
  return frame;
}

export function getWindow() {
  return getFrame().contentWindow;
}

export function getDocument() {
  return getFrame().contentDocument;
}

export function getSite() {
  const site = getWindow().site;
  if (!site) throw new Error('test host: window.site is not yet available');
  return site;
}

// Wait until the editor's async init() has finished. The harness already
// awaits this before importing tests, so individual tests usually don't
// need to call it — but it's here for safety inside beforeEach.
export async function waitForReady() {
  const site = getSite();
  await site.ready;
  return site;
}

// Wipe canvas + history between tests so they don't bleed state. Mirrors
// the work that File → New does, but without the menu round-trip. Also
// pins the viewport at 100% user zoom (PX_PER_MM identity) so
// screen-coord-based interaction tests stay deterministic regardless of
// the editor's initial-boot zoom.
export function resetSite() {
  const site = getSite();
  // First, so that clearing the canvas is not saved as an edit to a board a
  // test left open.
  site.boardSaver.detach_();
  site.fabric.discardActiveObject();
  site.fabric.clear();
  site.fabric.backgroundColor = '';
  site.commandStack.clear();
  site.setTool('select');
  site.setGridSnapEnabled(true);
  site.setGridSnapOverrideMm(null);
  site.fabric.setViewportTransform([PX_PER_MM, 0, 0, PX_PER_MM, 0, 0]);
  site.fabric.requestRenderAll();
  return site;
}

// For the tests of saved boards: nobody signed in, an empty MockStore, and
// a saver that remembers no images. Saves are immediate (flush()), never on
// a timer.
export async function resetBoards() {
  const site = resetSite();
  site.auth.becomeNobody();
  site.auth.calls.length = 0;
  await site.boardSaver.writing;
  site.boardSaver.detach_();
  site.boardSaver.lastUid = null;
  site.boardSaver.wantsSave = false;
  site.boardSaver.wantsOpen = null;
  const store = site.store;
  store.tree = {};
  store.blobs.clear();
  store.calls.length = 0;
  store.failures = {};
  const images = site.boardSaver.images;
  images.hashes.clear();
  images.kept.clear();
  images.missing.clear();
  site.boardName = 'Untitled-PCB';
  return site;
}
