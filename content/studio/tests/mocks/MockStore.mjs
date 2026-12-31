/**
 * @fileoverview A stand-in for mjs/Store.mjs: the same methods, in memory,
 * with no rules. Each call is recorded in calls; a test makes the next call
 * of a method fail with failNext(method). The server's time is `time`,
 * which a test sets.
 */
import {splitPath} from '../../mjs/storeKeys.mjs';

const SERVER_TIME = {'.sv': 'timestamp'};

export default class MockStore {
  constructor() {
    this.tree = {};
    this.blobs = new Map();
    this.calls = [];
    this.failures = {};
    this.time = 1000;
  }

  serverTime() {
    return SERVER_TIME;
  }

  /** @param {string} method */
  failNext(method) {
    this.failures[method] = new Error('MockStore: ' + method + ' failed');
  }

  call_(method, args) {
    this.calls.push([method, ...args]);
    const failure = this.failures[method];
    if (failure) {
      delete this.failures[method];
      throw failure;
    }
  }

  async get(path) {
    this.call_('get', [path]);
    let node = this.tree;
    for (const key of splitPath(path)) {
      if (node == null || typeof node !== 'object') return null;
      node = node[key];
    }
    return node == null ? null : structuredClone(node);
  }

  async update(changes) {
    this.call_('update', [changes]);
    for (const [path, value] of Object.entries(changes)) this.write_(splitPath(path), value);
  }

  async putBlob(path, blob) {
    this.call_('putBlob', [path]);
    this.blobs.set(splitPath(path).join('/'), blob);
  }

  async getBlob(path) {
    this.call_('getBlob', [path]);
    return this.blobs.get(splitPath(path).join('/')) || null;
  }

  async removeBlob(path) {
    this.call_('removeBlob', [path]);
    this.blobs.delete(splitPath(path).join('/'));
  }

  /** How many calls of a method there have been. */
  count(method) {
    return this.calls.filter((call) => call[0] === method).length;
  }

  write_(keys, value) {
    const filled = value === SERVER_TIME ? this.time : structuredClone(value);
    const parents = [];
    let node = this.tree;
    for (const key of keys.slice(0, -1)) {
      if (node[key] == null || typeof node[key] !== 'object') {
        if (filled === null) return;
        node[key] = {};
      }
      parents.push([node, key]);
      node = node[key];
    }
    const last = keys.at(-1);
    if (filled === null) {
      delete node[last];
      // The database keeps no empty branches.
      for (const [parent, key] of parents.reverse()) {
        if (Object.keys(parent[key]).length) break;
        delete parent[key];
      }
    } else {
      node[last] = filled;
    }
  }
}
