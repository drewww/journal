// Local drafts: a copy of each week's unsaved edits on this device, so a
// crash, a killed app (iOS does this to backgrounded apps), or a failed save
// never loses writing. Also a small log of the other device's version
// whenever "Keep mine" overwrites it, so nothing is silently destroyed.
//
//   draft = { doc, baseVersion, at }   baseVersion = server version the edits started from
//
// IndexedDB in browsers; createMemoryDrafts() for tests and environments without it.

const DB = 'notepad';
const DRAFTS = 'drafts';
const CONFLICTS = 'conflicts';
const MAX_CONFLICTS = 50;

export function createDrafts() {
  if (typeof indexedDB === 'undefined') return createMemoryDrafts();
  let dbp = null;
  const db = () => (dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(DRAFTS);
      req.result.createObjectStore(CONFLICTS, { autoIncrement: true });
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
    async logConflict(weekId, theirs) {
      await run(CONFLICTS, 'readwrite', (s) => s.add({ weekId, at: new Date().toISOString(), ...theirs }));
      const keys = await run(CONFLICTS, 'readonly', (s) => s.getAllKeys());
      if (keys.length > MAX_CONFLICTS) {
        await run(CONFLICTS, 'readwrite', (s) => s.delete(IDBKeyRange.upperBound(keys[keys.length - MAX_CONFLICTS - 1])));
      }
    },
    conflicts: () => run(CONFLICTS, 'readonly', (s) => s.getAll()),
  };
}

export function createMemoryDrafts() {
  const drafts = new Map();
  const conflicts = [];
  return {
    get: async (weekId) => structuredClone(drafts.get(weekId)),
    put: async (weekId, draft) => { drafts.set(weekId, structuredClone(draft)); },
    delete: async (weekId) => { drafts.delete(weekId); },
    logConflict: async (weekId, theirs) => { conflicts.push({ weekId, ...structuredClone(theirs) }); },
    conflicts: async () => structuredClone(conflicts),
  };
}

/** Same content? (Drafts that match the server are stale and can be dropped.) */
export const sameDoc = (a, b) => JSON.stringify(a) === JSON.stringify(b);
