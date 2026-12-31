/**
 * @fileoverview The icon sets <sl-icon> draws from
 * (research/studio/UI.md "Icons").
 */
import {registerIconLibrary, MATERIAL_ICONS_URL, BOOTSTRAP_ICONS_URL} from './deps.mjs';
import {isIconName} from './text.mjs';

// What an icon set answers for a name that isn't one: an address that
// fetches nothing, so the icon stays empty.
const NO_ICON = 'data:image/svg+xml,';

/**
 * Makes Material Symbols Outlined the default icon set, in place of
 * Shoelace's own Bootstrap Icons, and keeps Bootstrap Icons as
 * library="bootstrap" for the few Material has no icon for (the Discord
 * logo). Call it before any <sl-icon> is in the page.
 */
export function registerIcons() {
  registerIconLibrary('default', {
    resolver: (name) => isIconName(name) ? `${MATERIAL_ICONS_URL}${name}.svg` : NO_ICON,
    mutator: (svg) => svg.setAttribute('fill', 'currentColor'),
  });
  registerIconLibrary('bootstrap', {
    resolver: (name) => isIconName(name) ? `${BOOTSTRAP_ICONS_URL}${name}.svg` : NO_ICON,
    mutator: (svg) => svg.setAttribute('fill', 'currentColor'),
  });
}
