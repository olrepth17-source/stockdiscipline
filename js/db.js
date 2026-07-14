// db.js — IndexedDB ラッパー（Promise化）。外部送信なし・端末内のみ。

const DB_NAME = 'toushi-kiritsu';
const DB_VERSION = 1;
export const STORES = ['settings', 'theses', 'karte', 'positions', 'trades'];

let _dbPromise = null;

export function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // settings は単一レコード（key: 'app'）。それ以外は id をキーに。
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      for (const name of ['theses', 'karte', 'positions', 'trades']) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

function tx(store, mode) {
  return openDB().then((db) => db.transaction(store, mode).objectStore(store));
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAll(store) {
  const os = await tx(store, 'readonly');
  return reqToPromise(os.getAll());
}

export async function get(store, key) {
  const os = await tx(store, 'readonly');
  return reqToPromise(os.get(key));
}

export async function put(store, value) {
  const os = await tx(store, 'readwrite');
  await reqToPromise(os.put(value));
  return value;
}

export async function del(store, key) {
  const os = await tx(store, 'readwrite');
  return reqToPromise(os.delete(key));
}

export async function clearStore(store) {
  const os = await tx(store, 'readwrite');
  return reqToPromise(os.clear());
}

// 全ストアをまとめて取得（エクスポート用）。
export async function dumpAll() {
  const out = {};
  for (const name of STORES) out[name] = await getAll(name);
  return out;
}

// インポート：全消去して置き換え。
export async function replaceAll(data) {
  for (const name of STORES) {
    await clearStore(name);
    const rows = data[name] || [];
    for (const row of rows) await put(name, row);
  }
}

export function uid() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}
