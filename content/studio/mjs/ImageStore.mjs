/**
 * @fileoverview A person's images in Storage, each kept once under the hash
 * of its bytes (research/studio/DATA.md "Images"). It turns an embedded
 * image into a hash, uploading the bytes the first time, and a hash back
 * into an embedded image.
 */
import {blobToDataUrl, dataUrlToBlob, hashBlob} from './imagerefs.mjs';
import {imagePath} from './storeKeys.mjs';

export default class ImageStore {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.store A Store.
   * @param {function(string, !Object): string} settings.placeholder Makes
   *     the image shown in place of one that is missing, from its hash and
   *     the object it is in.
   */
  constructor(settings) {
    this.store = settings.store;
    this.placeholder = settings.placeholder;
    // Data URL to hash. Keyed by the string itself: the canvas hands back
    // the same string each time, so a big image is hashed once.
    this.hashes = new Map();
    // "uid/hash" of every image known to be in Storage.
    this.kept = new Set();
    // Hashes that were looked for and not found.
    this.missing = new Set();
  }

  /**
   * @param {string} dataUrl
   * @return {!Promise<string>} The hash of the image's bytes.
   */
  async hashOf(dataUrl) {
    let hash = this.hashes.get(dataUrl);
    if (!hash) {
      hash = await hashBlob(await dataUrlToBlob(dataUrl));
      this.hashes.set(dataUrl, hash);
    }
    return hash;
  }

  /**
   * Makes sure an image is in Storage, and names it.
   * @param {string} uid
   * @param {string} dataUrl
   * @return {!Promise<string>} Its hash.
   */
  async put(uid, dataUrl) {
    const hash = await this.hashOf(dataUrl);
    // A placeholder stands for an image that isn't there: it keeps the
    // missing image's hash, and is never uploaded in its place.
    if (this.missing.has(hash) || this.kept.has(uid + '/' + hash)) return hash;
    await this.store.putBlob(imagePath(uid, hash), await dataUrlToBlob(dataUrl));
    this.kept.add(uid + '/' + hash);
    return hash;
  }

  /**
   * @param {string} uid
   * @param {string} hash
   * @param {!Object} holder The serialized object the image is in.
   * @return {!Promise<string>} The image as a data URL, or a placeholder
   *     when Storage has no such image.
   */
  async get(uid, hash, holder) {
    const blob = await this.store.getBlob(imagePath(uid, hash));
    let dataUrl;
    if (blob) {
      dataUrl = await blobToDataUrl(blob);
      this.kept.add(uid + '/' + hash);
    } else {
      dataUrl = this.placeholder(hash, holder);
      this.missing.add(hash);
    }
    this.hashes.set(dataUrl, hash);
    return dataUrl;
  }
}
