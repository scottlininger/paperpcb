/**
 * @fileoverview Every third-party module Studio uses, pinned, in one place.
 * Nothing else in Studio names a CDN address, except firebasedeps.mjs, which
 * holds Firebase apart so that a page with nobody signed in never loads it.
 *
 * Two things can't come through a module and are pinned in index.html
 * instead: Shoelace's dark theme stylesheet, which must be the same version
 * as SHOELACE_VERSION, and the Inter font.
 */

// Fabric.js, version 6.0.2: the canvas, selection and transforms.
export * as fabric from 'https://esm.sh/fabric@6.0.2';

// Shoelace, version 2.12.0. The autoloader registers each component the
// first time its tag appears in the page. It works out where to fetch
// components from by finding its own <script> tag; imported as a module it
// has none, so the base path is set here, before any Shoelace tag exists.
export const SHOELACE_VERSION = '2.12.0';
import {setBasePath} from 'https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.12.0/cdn/utilities/base-path.js';
import 'https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.12.0/cdn/shoelace-autoloader.js';
setBasePath('https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.12.0/cdn/');
export {registerIconLibrary} from 'https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.12.0/cdn/utilities/icon-library.js';

/** Material Symbols Outlined, version 0.51.0: one SVG per icon. */
export const MATERIAL_ICONS_URL = 'https://cdn.jsdelivr.net/npm/@material-symbols/svg-600@0.51.0/outlined/';

/** Bootstrap Icons, version 1.11.0: for the few Material has no icon for. */
export const BOOTSTRAP_ICONS_URL = 'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.0/icons/';

/**
 * Google Identity Services: the One Tap card. Google serves it unversioned
 * only, as a classic script (GoogleIdentity.mjs loads it on demand).
 */
export const GOOGLE_IDENTITY_URL = 'https://accounts.google.com/gsi/client';
