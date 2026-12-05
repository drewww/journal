// Local drafts: a copy of each week's unsaved edits on this device, so a
// crash, a killed app (iOS does this to backgrounded apps), or a failed save
// never loses writing.
//
//   draft = { doc, baseVersion, at }   baseVersion = server version the edits started from
//
// IndexedDB in browsers; createMemoryDrafts() for tests and environments without it.

const DB = 'journal';
const DRAFTS = 'drafts';

export function createDrafts() {
  if (typeof indexedDB === 'undefined') return createMemoryDrafts();
  let dbp = null;
  const db = () => (dbp ??= new Promise((resolve, reject) => {
    // v2 dropped the "conflicts" store (a log of overwritten versions that
    // nothing showed; backups cover that now).
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFTS)) db.createObjectStore(DRAFTS);
      if (db.objectStoreNames.contains('conflicts')) db.deleteObjectStore('conflicts');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const run = async (store, mode, fn) => {
    const tx = (await db()).transaction(store, mode);
    const req = fn(tx.objectStore(store));
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  return {
    get: (weekId) => run(DRAFTS, 'readonly', (s) => s.get(weekId)),
    put: (weekId, draft) => run(DRAFTS, 'readwrite', (s) => s.put(draft, weekId)),
    delete: (weekId) => run(DRAFTS, 'readwrite', (s) => s.delete(weekId)),
  };
}

export function createMemoryDrafts() {
  const drafts = new Map();
  return {
    get: async (weekId) => structuredClone(drafts.get(weekId)),
    put: async (weekId, draft) => { drafts.set(weekId, structuredClone(draft)); },
    delete: async (weekId) => { drafts.delete(weekId); },
  };
}

/** Same content? (Drafts that match the server are stale and can be dropped.) */
export const sameDoc = (a, b) => JSON.stringify(a) === JSON.stringify(b);
