/**
 * @fileoverview Pure checks for strings that come from a person or a file
 * before they reach a sink that isn't plain text
 * (research/studio/SECURITY.md "User content"). Plain text needs no check:
 * it goes through textContent. No DOM, no dependencies.
 */

/** The icon shown when a name isn't one. */
export const FALLBACK_ICON = 'circle';

const ICON_NAME = /^[a-z0-9_]{1,64}$/;
const BOOTSTRAP_ICON_NAME = /^[a-z0-9-]{1,64}$/;

/**
 * An icon's name, or the fallback. The name becomes part of the address
 * the icon's SVG is fetched from, and that SVG is put into the page, so a
 * name from a part's definition must not be able to point anywhere else
 * (research/studio/SECURITY.md "Icon names").
 * @param {*} name
 * @return {string}
 */
export function safeIconName(name) {
  return typeof name === 'string' && ICON_NAME.test(name) ? name : FALLBACK_ICON;
}

/**
 * Whether a name is safe to put in an icon set's address. Material names use
 * underscores and Bootstrap's use dashes; neither has a dot or a slash.
 * @param {*} name
 * @return {boolean}
 */
export function isIconName(name) {
  return typeof name === 'string' && (ICON_NAME.test(name) || BOOTSTRAP_ICON_NAME.test(name));
}

/**
 * Whether an address is an image embedded as a data URL: the only kind of
 * image address a file or the clipboard may carry
 * (research/studio/SECURITY.md "Image addresses").
 * @param {*} url
 * @return {boolean}
 */
export function isImageDataUrl(url) {
  return typeof url === 'string' && /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(url);
}
