/**
 * @fileoverview Image sizes, so each <img> gets a width and height and the
 *     page doesn't jump as images load. SVG, PNG, JPEG and GIF.
 */

/**
 * Reads an image's size from its bytes.
 * @param {!Uint8Array} bytes The file.
 * @param {string} ext Its extension, like ".png".
 * @return {?{width: number, height: number}} Null when it can't tell.
 */
export function imageSize(bytes, ext) {
  switch (ext.toLowerCase()) {
    case '.svg': return svgSize(new TextDecoder().decode(bytes));
    case '.png': return pngSize(bytes);
    case '.jpg':
    case '.jpeg': return jpegSize(bytes);
    case '.gif': return gifSize(bytes);
    default: return null;
  }
}

/**
 * An SVG's size from its width and height, or else its viewBox.
 * @param {string} text
 * @return {?{width: number, height: number}}
 */
function svgSize(text) {
  const tag = text.match(/<svg\b[^>]*>/i)?.[0];
  if (!tag) return null;
  const attr = (name) => tag.match(new RegExp(`\\s${name}="([\\d.]+)(px)?"`))?.[1];
  const width = attr('width');
  const height = attr('height');
  if (width && height) return { width: Math.round(+width), height: Math.round(+height) };
  const box = tag.match(/viewBox="([^"]+)"/)?.[1].trim().split(/[\s,]+/).map(Number);
  if (box?.length === 4) return { width: Math.round(box[2]), height: Math.round(box[3]) };
  return null;
}

/**
 * A PNG's size, from its IHDR chunk.
 * @param {!Uint8Array} b
 * @return {?{width: number, height: number}}
 */
function pngSize(b) {
  if (b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/**
 * A JPEG's size, from its first start-of-frame marker.
 * @param {!Uint8Array} b
 * @return {?{width: number, height: number}}
 */
function jpegSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const length = (b[i + 2] << 8) | b[i + 3];
    // SOF0 to SOF15, except DHT (c4), JPG (c8) and DAC (cc).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + length;
  }
  return null;
}

/**
 * A GIF's size, from its header.
 * @param {!Uint8Array} b
 * @return {?{width: number, height: number}}
 */
function gifSize(b) {
  if (b.length < 10 || b[0] !== 0x47) return null;
  return { width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8) };
}

/**
 * Adds width and height to each <img> that has neither.
 * @param {string} html A page.
 * @param {function(string): ?{width: number, height: number}} sizeOf Looks up
 *     an image by its src as written; null when it isn't known.
 * @return {string} The page, with the sizes added.
 */
export function addImageSizes(html, sizeOf) {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\swidth=/i.test(tag) || /\sheight=/i.test(tag)) return tag;
    const src = tag.match(/\ssrc="([^"]+)"/i)?.[1];
    const size = src && sizeOf(src);
    if (!size) return tag;
    return tag.replace(/^<img/i, `<img width="${size.width}" height="${size.height}"`);
  });
}
