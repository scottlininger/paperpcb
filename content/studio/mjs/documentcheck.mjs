/**
 * @fileoverview Checks a board's objects as they arrive from outside: a file
 * someone opened, or a paste from another tab. Fabric rebuilds whatever a
 * file describes, so the file is held to what the editor itself writes
 * before Fabric sees it (research/studio/SECURITY.md "Opened files"). Pure:
 * no DOM, no Fabric.
 */
import {isImageDataUrl} from './text.mjs';

/** The most objects a board may hold, counting the ones inside groups. */
export const MAX_OBJECTS = 20000;

/** How deep groups may nest. */
export const MAX_DEPTH = 8;

/** The longest text object, and the longest colour, in characters. */
export const MAX_TEXT_LENGTH = 10000;
const MAX_COLOR_LENGTH = 100;

/** The most points in one trace or outline. */
export const MAX_POINTS = 10000;

/** The largest coordinate or size, in millimetres either side of zero. */
export const MAX_NUMBER = 1e6;

// The Fabric classes the editor creates, as Fabric names them in JSON.
// Compared without case or dashes, so "IText" and "i-text" are one.
const TYPES = new Set(['rect', 'circle', 'text', 'itext', 'group', 'image', 'polyline']);

// The entity kinds (entities/*.mjs `static kind`).
const KINDS = new Set(['pin', 'trace', 'component', 'raster-image', 'text']);

const NUMBERS = [
  'left', 'top', 'width', 'height', 'scaleX', 'scaleY', 'angle', 'skewX',
  'skewY', 'strokeWidth', 'radius', 'fontSize', 'opacity', 'rx', 'ry',
];
const COLORS = ['fill', 'stroke', 'backgroundColor'];

/** Why a board's objects were refused. */
export class DocumentError extends Error {}

function fail(why) {
  throw new DocumentError(why);
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_NUMBER;
}

/**
 * Checks a list of serialized objects, and returns it. It throws a
 * DocumentError at the first thing the editor would not have written: an
 * unknown Fabric type or entity kind, a number that isn't finite, a colour
 * that isn't a plain string, or an image that isn't embedded. The one thing
 * it changes is to drop a part's image path, which only means something
 * inside the library.
 * @param {*} objects
 * @return {!Array<!Object>}
 */
export function checkObjects(objects) {
  if (!Array.isArray(objects)) fail('The objects are not a list.');
  const count = {n: 0};
  for (const object of objects) checkObject(object, 0, count);
  return objects;
}

function checkObject(object, depth, count) {
  if (!isPlainObject(object)) fail('An object is not an object.');
  if (++count.n > MAX_OBJECTS) fail('Too many objects.');
  if (depth > MAX_DEPTH) fail('Groups are nested too deeply.');

  const type = typeof object.type === 'string' ? object.type.toLowerCase().replace(/-/g, '') : '';
  if (!TYPES.has(type)) fail('An object has a type the editor does not make.');

  for (const key of NUMBERS) {
    if (object[key] != null && !isNumber(object[key])) fail(`An object's ${key} is not a number.`);
  }
  for (const key of COLORS) {
    const value = object[key];
    if (value != null && (typeof value !== 'string' || value.length > MAX_COLOR_LENGTH)) {
      fail(`An object's ${key} is not a colour.`);
    }
  }
  // Neither is something the editor writes, and each can name an address
  // for Fabric to load.
  if (object.clipPath != null) fail('An object has a clip path.');
  if (Array.isArray(object.filters) ? object.filters.length : object.filters != null) {
    fail('An image has filters.');
  }

  if (type === 'image' && !isImageDataUrl(object.src)) fail('An image is not embedded.');
  if (object.text != null && (typeof object.text !== 'string' || object.text.length > MAX_TEXT_LENGTH)) {
    fail('A text is not text.');
  }
  if (object.points != null) checkPoints(object.points);
  if (object.data != null) checkData(object.data);

  if (object.objects != null) {
    if (!Array.isArray(object.objects)) fail('A group has no list of objects.');
    for (const child of object.objects) checkObject(child, depth + 1, count);
  }
}

function checkPoints(points) {
  if (!Array.isArray(points) || points.length > MAX_POINTS) fail('A line has no list of points.');
  for (const point of points) {
    if (!isPlainObject(point) || !isNumber(point.x) || !isNumber(point.y)) fail('A point is not a point.');
  }
}

function checkData(data) {
  if (!isPlainObject(data)) fail("An object's data is not an object.");
  if (data.kind != null && !KINDS.has(data.kind)) fail('An object has a kind the editor does not make.');
  if (data.kind !== 'component' || data.def == null) return;

  const def = data.def;
  if (!isPlainObject(def)) fail("A part's definition is not an object.");
  // A base address belongs to a definition loaded from the library, never
  // to one that arrived in a file.
  delete def._baseURL;
  if (def.image == null) return;
  if (!isPlainObject(def.image) || !isImageDataUrl(def.image.embed)) fail("A part's image is not embedded.");
  delete def.image.src;
}
