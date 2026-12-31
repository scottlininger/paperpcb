/**
 * @fileoverview The Firebase modular SDK, version 12.19.0, pinned. It is
 * apart from deps.mjs because every page imports that one: Firebase is only
 * loaded when there is something to sign in to (startstudio.mjs), and never
 * by the tests. Only Auth.mjs, Store.mjs and firebaseapp.mjs import this
 * (research/studio/ARCHITECTURE.md "Third-party code").
 */
export {getApps, initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
export {
  GoogleAuthProvider,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  linkWithCredential,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
export {
  connectDatabaseEmulator,
  get,
  getDatabase,
  ref,
  serverTimestamp,
  update,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js';
export {
  connectStorageEmulator,
  deleteObject,
  getBlob,
  getStorage,
  ref as storageRef,
  uploadBytes,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-storage.js';
