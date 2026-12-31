/**
 * @fileoverview Studio's entry module: the only script index.html loads. It
 * registers the icon sets, creates the editor and starts it.
 */
import {registerIcons} from './icons.mjs';
import {APP_NAME} from './config.mjs';
import EditorSite from './EditorSite.mjs';

registerIcons();
document.title = APP_NAME;

const site = new EditorSite();
// The test runner reaches the editor in its iframe through window.site, and
// waits on site.ready (research/studio/TESTING.md "How the page works").
window.site = site;
site.start();
