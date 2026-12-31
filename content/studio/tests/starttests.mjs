/**
 * @fileoverview The entry module of the editor the tests drive
 * (tests/editor.html, in the runner's iframe). The same as
 * mjs/startstudio.mjs, with a FakeAuth and a MockStore in place of Firebase: the tests never
 * load Firebase (research/studio/TESTING.md "How the page works").
 */
import {registerIcons} from '../mjs/icons.mjs';
import EditorSite from '../mjs/EditorSite.mjs';
import FakeAuth from './mocks/FakeAuth.mjs';
import MockStore from './mocks/MockStore.mjs';

registerIcons();

// Google's script is not loaded either: One Tap is a stand-in that does
// nothing.
const makeGoogle = () => ({load: () => Promise.resolve(), prompt() {}, cancel() {}});

const site = new EditorSite({auth: new FakeAuth(), store: new MockStore(), makeGoogle});
// The runner reaches the editor through window.site and waits on site.ready.
window.site = site;
site.start();
