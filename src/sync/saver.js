// The save loop for one week (optimistic concurrency: storage/interface.js).
//
//   changed()   – the week was edited: save ~1.5 s after the last change
//   flush()     – save now (on blur, tab switch, week navigation); resolves
//                 when the week is saved, or when saving has failed/conflicted
//
// Guarantees (tested in tests/saver.test.js):
//   - at most one save in flight; edits made during a save trigger another
//   - a save sends the latest snapshot, never a stale one
//   - network failures retry with backoff and never drop edits
//   - a conflict (someone else saved this week) stops auto-saving and is
//     reported; the caller resolves it with keepMine() or takeTheirs()
//
// Status: 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

export const DEBOUNCE_MS = 1500;
export const RETRY_MS = [2000, 5000, 10000, 30000];

/**
 * @param store       storage backend (see storage/interface.js)
 * @param weekId
 * @param version     version the current doc was loaded at (0 = new week)
 * @param snapshot    () => the week doc to save, as of now
 * @param onStatus    (status, detail) on every change of status
 * @param onConflict  ({ doc, version }) the other device's week
 */
export function createSaver({ store, weekId, version, snapshot, onStatus = () => {}, onConflict = () => {}, debounceMs = DEBOUNCE_MS }) {
  let status = 'saved';
  let dirty = false;
  let inFlight = null; // Promise of the current save
  let timer = null;
  let attempt = 0; // consecutive failures, for backoff
  let lastError = null;
  let disposed = false;
  let waiters = []; // flush() promises waiting for the loop to settle

  const set = (next, detail) => {
    if (status === next && !detail) return;
    status = next;
    onStatus(status, detail);
  };

  const schedule = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      run();
    }, ms);
  };

  /** Settled = nothing more will happen without a new change or an explicit call. */
  const settleWaiters = () => {
    if (inFlight || (dirty && status !== 'error' && status !== 'conflict')) return;
    const w = waiters;
    waiters = [];
    w.forEach((resolve) => resolve(status));
  };

  async function run(opts = {}) {
    if (disposed || inFlight || !dirty || status === 'conflict') return settleWaiters();
    clearTimeout(timer);
    timer = null;
    dirty = false;
    const doc = snapshot();
    set('saving');
    inFlight = store.putWeek(weekId, doc, version, opts);
    let res;
    try {
      res = await inFlight;
    } catch (err) {
      inFlight = null;
      if (disposed) return;
      dirty = true; // nothing was saved; this snapshot (or a newer one) must go out
      lastError = err;
      set('error', err);
      schedule(RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
      return settleWaiters();
    }
    inFlight = null;
    if (disposed) return;
    attempt = 0;
    lastError = null;
    if (res.ok) {
      version = res.version;
      if (dirty) return run(); // edited while saving: save again right away
      set('saved');
      return settleWaiters();
    }
    // Conflict: another device saved this week. Stop; let the user decide.
    dirty = true;
    set('conflict');
    onConflict({ doc: res.doc, version: res.version });
    settleWaiters();
  }

  return {
    get status() { return status; },
    get version() { return version; },
    get lastError() { return lastError; },
    /** True if there are edits not yet confirmed saved. */
    get unsaved() { return dirty || !!inFlight; },

    changed() {
      if (disposed) return;
      dirty = true;
      if (status === 'conflict') return; // keep collecting edits, but don't save over theirs
      if (!inFlight) set(status === 'error' ? 'error' : 'dirty');
      schedule(debounceMs);
    },

    /** Save now. `keepalive` lets the request outlive the page (pagehide). */
    flush({ keepalive = false } = {}) {
      if (disposed) return Promise.resolve(status);
      const p = new Promise((resolve) => waiters.push(resolve));
      if (status === 'error') attempt = 0; // an explicit flush retries now
      run({ keepalive });
      return p;
    },

    /** Resolve a conflict by overwriting the other device's version with ours. */
    keepMine(theirVersion) {
      version = theirVersion;
      dirty = true;
      set('dirty');
      return this.flush();
    },

    /** Resolve a conflict by adopting theirs: the caller reloads the editor with their doc. */
    takeTheirs(theirVersion) {
      version = theirVersion;
      dirty = false;
      clearTimeout(timer);
      set('saved');
      settleWaiters();
    },

    dispose() {
      disposed = true;
      clearTimeout(timer);
      settleWaiters();
    },
  };
}
