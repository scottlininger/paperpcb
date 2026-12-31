/**
 * @fileoverview The entry module of the editor the tests drive
 * (tests/editor.html, in the runner's iframe). The same as
 * mjs/startstudio.mjs, with a FakeAuth in place of Firebase: the tests never
 * load Firebase (research/studio/TESTING.md "How the page works").
 */
import {registerIcons} from '../mjs/icons.mjs';
import EditorSite from '../mjs/EditorSite.mjs';
import FakeAuth from './mocks/FakeAuth.mjs';

registerIcons();

const site = new EditorSite({auth: new FakeAuth()});
// The runner reaches the editor through window.site and waits on site.ready.
window.site = site;
site.start();
