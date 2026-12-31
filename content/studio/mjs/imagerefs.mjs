/**
 * @fileoverview Images in and out of a saved object. On the canvas, in a
 * file and on the clipboard an image is embedded as a data URL. In a saved
 * board it is a reference, "pcb-image:{hash}", and the bytes are in Storage
 * once (research/studio/DATA.md "Images"). No Fabric, no Firebase.
 */
import {isImageDataUrl} from './text.mjs';
import {isHash} from './storeKeys.mjs';

/** What a reference starts with. */
export const IMAGE_REF = 'pcb-image:';

// The only keys an image is ever under: a Fabric image's src, and a part's
// definition's image.embed.
const IMAGE_KEYS = new Set(['src', 'embed']);

/**
 * @param {string} hash
 * @return {string} The reference to that image.
 */
export function imageRef(hash) {
  return IMAGE_REF + hash;
}

/**
 * @param {*} value
 * @return {?string} The hash a reference names, or null when it isn't one.
 */
export function hashOfRef(value) {
  if (typeof value !== 'string' || !value.startsWith(IMAGE_REF)) return null;
  const hash = value.slice(IMAGE_REF.length);
  return isHash(hash) ? hash : null;
}

/**
 * Every place in a serialized object that holds an image, embedded or by
 * reference.
 * @param {*} json An object as Fabric serializes it.
 * @return {!Array<{holder: !Object, key: string, value: string}>} holder is
 *     the object the image is in, which for a Fabric image has its width
 *     and height.
 */
export function imageSlots(json) {
  const slots = [];
  walk(json, slots);
  return slots;
}

function walk(node, slots) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, slots);
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string') {
        if (IMAGE_KEYS.has(key) && (isImageDataUrl(value) || hashOfRef(value))) slots.push({holder: node, key, value});
      } else {
        walk(value, slots);
      }
    }
  }
}

/**
 * Swaps every embedded image in a serialized object for its reference. The
 * object is changed in place: pass a copy.
 * @param {!Object} json
 * @param {function(string): !Promise<string>} hashOf Takes a data URL and
 *     resolves with the hash it is kept under.
 * @return {!Promise<!Object>} json.
 */
export async function embedsToRefs(json, hashOf) {
  for (const slot of imageSlots(json)) {
    if (!isImageDataUrl(slot.value)) continue;
    slot.holder[slot.key] = imageRef(await hashOf(slot.value));
  }
  return json;
}

/**
 * Swaps every reference in a serialized object for the image embedded. The
 * object is changed in place.
 * @param {!Object} json
 * @param {function(string, !Object): !Promise<string>} dataUrlOf Takes a
 *     hash and the object the image is in, and resolves with a data URL.
 * @return {!Promise<!Object>} json.
 */
export async function refsToEmbeds(json, dataUrlOf) {
  for (const slot of imageSlots(json)) {
    const hash = hashOfRef(slot.value);
    if (hash) slot.holder[slot.key] = await dataUrlOf(hash, slot.holder);
  }
  return json;
}

/**
 * @param {string} dataUrl
 * @return {!Promise<!Blob>} The image's bytes, with its type.
 */
export async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}

/**
 * @param {!Blob} blob
 * @return {!Promise<string>}
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * @param {!Blob} blob
 * @return {!Promise<string>} The SHA-256 of its bytes, in hex.
 */
export async function hashBlob(blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
