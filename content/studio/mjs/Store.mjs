/**
 * @fileoverview Studio's only door to the Realtime Database and to Storage
 * (research/studio/DATA.md "The Store"). Everything else is handed a Store
 * and never imports Firebase. tests/mocks/MockStore.mjs has the same
 * methods, in memory. The rules decide what a signed-in person may read and
 * write (research/studio/SECURITY.md "Rules").
 */
import {
  connectStorageEmulator, deleteObject, get, getBlob, getDatabase, getStorage, ref, serverTimestamp, storageRef, update, uploadBytes,
} from './firebasedeps.mjs';
import {firebaseApp} from './firebaseapp.mjs';
import {usesEmulator} from './emulator.mjs';
import {splitPath} from './storeKeys.mjs';

/** Where firebase.json puts the Storage emulator. */
const STORAGE_EMULATOR = ['127.0.0.1', 9299];

let storageConnected = false;

export default class Store {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.config FIREBASE_CONFIG.
   */
  constructor(settings) {
    const app = firebaseApp(settings.config);
    this.db = getDatabase(app);
    this.storage = getStorage(app);
    if (usesEmulator() && !storageConnected) {
      connectStorageEmulator(this.storage, ...STORAGE_EMULATOR);
      storageConnected = true;
    }
  }

  /**
   * @return {!Object} A value the server replaces with its own time when it
   *     is written.
   */
  serverTime() {
    return serverTimestamp();
  }

  /**
   * @param {string} path
   * @return {!Promise<*>} What is there, or null.
   */
  async get(path) {
    return (await get(ref(this.db, splitPath(path).join('/')))).val();
  }

  /**
   * Writes several places at once: all of them, or none.
   * @param {!Object<string, *>} changes Each path and its new value; null
   *     deletes.
   * @return {!Promise<void>}
   */
  async update(changes) {
    const clean = {};
    for (const [path, value] of Object.entries(changes)) clean[splitPath(path).join('/')] = value;
    await update(ref(this.db), clean);
  }

  /**
   * @param {string} path
   * @param {!Blob} blob Its type is kept as the file's content type.
   * @return {!Promise<void>}
   */
  async putBlob(path, blob) {
    await uploadBytes(storageRef(this.storage, splitPath(path).join('/')), blob, {contentType: blob.type});
  }

  /**
   * @param {string} path
   * @return {!Promise<?Blob>} The file, or null when there is none.
   */
  async getBlob(path) {
    try {
      return await getBlob(storageRef(this.storage, splitPath(path).join('/')));
    } catch (e) {
      if (e && e.code === 'storage/object-not-found') return null;
      throw e;
    }
  }

  /**
   * @param {string} path
   * @return {!Promise<void>} Resolves when the file is gone, or was never
   *     there.
   */
  async removeBlob(path) {
    try {
      await deleteObject(storageRef(this.storage, splitPath(path).join('/')));
    } catch (e) {
      if (!e || e.code !== 'storage/object-not-found') throw e;
    }
  }
}
