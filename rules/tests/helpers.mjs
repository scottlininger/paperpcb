/**
 * Shared pieces for the emulator suite (npm run test:emulator), which runs
 * under `firebase emulators:exec --only auth,database,storage`. That
 * command sets FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_DATABASE_EMULATOR_HOST
 * and FIREBASE_STORAGE_EMULATOR_HOST.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase } from 'firebase/database';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

export const PROJECT = 'paperpcb';
export const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
export const DB_HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
export const STORAGE_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
if (!AUTH_HOST || !DB_HOST || !STORAGE_HOST) throw new Error('Run with npm run test:emulator (the emulators must be up).');

let clients = 0;
const apps = [];

/**
 * A fresh client on the emulators, like one browser: its own Auth and its
 * own database connection.
 * @return {{auth: !Object, database: !Object, storage: !Object}}
 */
export function newClient() {
  const app = initializeApp({
    apiKey: 'fake-api-key',
    projectId: PROJECT,
    authDomain: 'localhost',
    databaseURL: 'https://' + PROJECT + '-default-rtdb.firebaseio.com',
    storageBucket: PROJECT + '.firebasestorage.app',
  }, 'client-' + clients++);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://' + AUTH_HOST, { disableWarnings: true });
  const database = getDatabase(app);
  const [host, port] = DB_HOST.split(':');
  connectDatabaseEmulator(database, host, Number(port));
  const storage = getStorage(app);
  const [storageHost, storagePort] = STORAGE_HOST.split(':');
  connectStorageEmulator(storage, storageHost, Number(storagePort));
  return { auth, database, storage };
}

/** A unique address per test, so tests never share accounts. */
export function uniqueEmail(label) {
  return label + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '@example.com';
}

/**
 * A client signed in as a brand new password account.
 * @param {string} label
 * @return {!Promise<{auth: !Object, database: !Object, storage: !Object, uid: string, email: string}>}
 */
export async function signedInClient(label) {
  const client = newClient();
  const email = uniqueEmail(label);
  const { user } = await createUserWithEmailAndPassword(client.auth, email, 'secret-' + label);
  return { ...client, uid: user.uid, email };
}

/** Closes every client this file made, so node can exit. */
export function closeClients() {
  return Promise.all(apps.splice(0).map((app) => deleteApp(app)));
}
