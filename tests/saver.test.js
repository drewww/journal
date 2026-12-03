import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createSaver, DEBOUNCE_MS, RETRY_MS } from '../src/sync/saver.js';
import { createMemoryStore } from '../src/storage/memory.js';
import { sampleWeek } from './storage-contract.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A saver over a memory store, with an editable "current doc" and a status log. */
function setup({ latency = 0, version = 0, store = createMemoryStore({ latency }) } = {}) {
  let text = 'v0';
  const log = [];
  const conflicts = [];
  const saver = createSaver({
    store,
    weekId: '2026-W49',
    version,
    snapshot: () => sampleWeek('2026-W49', text),
    onStatus: (s) => log.push(s),
    onConflict: (c) => conflicts.push(c),
  });
  const edit = (t) => { text = t; saver.changed(); };
  // Read back what the store holds (advancing the fake clock past any simulated latency).
  const saved = async () => {
    const p = store.getWeek('2026-W49');
    await vi.advanceTimersByTimeAsync(latency);
    return (await p).doc?.days['2026-12-02'][0].text;
  };
  return { store, saver, edit, saved, log, conflicts };
}

/** Count concurrent putWeek calls on a store. */
function trackConcurrency(store) {
  const put = store.putWeek.bind(store);
  const stats = { now: 0, max: 0, calls: 0 };
  store.putWeek = async (...args) => {
    stats.now++; stats.calls++; stats.max = Math.max(stats.max, stats.now);
    try { return await put(...args); } finally { stats.now--; }
  };
  return stats;
}

describe('debounced saving', () => {
  it('waits for a pause in typing, then saves once with the latest text', async () => {
    const { saver, edit, saved, log } = setup();
    edit('a');
    await vi.advanceTimersByTimeAsync(1000);
    edit('ab');
    await vi.advanceTimersByTimeAsync(1000);
    edit('abc');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
    expect(await saved()).toBeUndefined(); // not yet
    await vi.advanceTimersByTimeAsync(1);
    expect(await saved()).toBe('abc');
    expect(saver.status).toBe('saved');
    expect(saver.version).toBe(1);
    expect(log).toEqual(['dirty', 'saving', 'saved']);
  });

  it('does nothing if nothing changed', async () => {
    const { store, saver } = setup();
    const stats = trackConcurrency(store);
    await saver.flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stats.calls).toBe(0);
    expect(saver.status).toBe('saved');
  });
});

describe('flush', () => {
  it('saves immediately (blur, tab switch, navigation)', async () => {
    const { saver, edit, saved } = setup();
    edit('now');
    await saver.flush();
    expect(await saved()).toBe('now');
    expect(saver.unsaved).toBe(false);
  });

  it('waits for an in-flight save and then sends edits made during it', async () => {
    const { saver, edit, saved, store } = setup({ latency: 300 });
    const stats = trackConcurrency(store);
    edit('first');
    const p1 = saver.flush();
    await vi.advanceTimersByTimeAsync(100); // first save in flight
    edit('second');
    const p2 = saver.flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p1).toBe('saved');
    expect(await p2).toBe('saved');
    expect(await saved()).toBe('second');
    expect(stats.max).toBe(1); // never two saves at once
    expect(saver.version).toBe(2);
  });
});

describe('edits during a save', () => {
  it('are saved by an immediate follow-up save, one at a time', async () => {
    const { saver, edit, saved, store } = setup({ latency: 500 });
    const stats = trackConcurrency(store);
    edit('one');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 100); // save of "one" in flight
    edit('two');
    edit('three');
    await vi.advanceTimersByTimeAsync(400); // first save completes → follow-up starts
    await vi.advanceTimersByTimeAsync(600);
    expect(await saved()).toBe('three');
    expect(stats.max).toBe(1);
    expect(stats.calls).toBe(2);
    expect(saver.status).toBe('saved');
  });
});

describe('network failures', () => {
  it('retry with backoff and never drop edits', async () => {
    const { saver, edit, saved, store, log } = setup();
    store.failNext(2);
    edit('important');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(saver.status).toBe('error');
    expect(saver.lastError.message).toMatch('simulated');
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]); // retry 1 fails
    expect(saver.status).toBe('error');
    edit('important, edited while offline');
    await vi.advanceTimersByTimeAsync(RETRY_MS[1]); // retry 2 succeeds
    expect(await saved()).toBe('important, edited while offline');
    expect(saver.status).toBe('saved');
    expect(log.filter((s) => s === 'error').length).toBeGreaterThanOrEqual(1);
  });

  it('an explicit flush retries right away', async () => {
    const { saver, edit, saved, store } = setup();
    store.failNext(1);
    edit('x');
    expect(await saver.flush()).toBe('error');
    expect(await saver.flush()).toBe('saved');
    expect(await saved()).toBe('x');
  });

  it('backs off progressively and caps the delay', async () => {
    const { saver, edit, store } = setup();
    const stats = trackConcurrency(store);
    store.failNext(100);
    edit('x');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    const total = RETRY_MS.reduce((a, b) => a + b, 0) + RETRY_MS.at(-1) * 2;
    await vi.advanceTimersByTimeAsync(total);
    expect(stats.calls).toBe(1 + RETRY_MS.length + 2);
    expect(saver.status).toBe('error');
  });
});

describe('conflicts', () => {
  async function conflicted() {
    const t = setup();
    await t.store.putWeek('2026-W49', sampleWeek('2026-W49', 'from the phone'), 0); // another device
    t.edit('from the laptop');
    await t.saver.flush();
    return t;
  }

  it('stop auto-saving and report the other version', async () => {
    const { saver, conflicts, saved } = await conflicted();
    expect(saver.status).toBe('conflict');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].version).toBe(1);
    expect(conflicts[0].doc.days['2026-12-02'][0].text).toBe('from the phone');
    expect(await saved()).toBe('from the phone'); // nothing overwritten
  });

  it('keep collecting edits without saving over theirs', async () => {
    const { saver, edit, store, saved } = await conflicted();
    const stats = trackConcurrency(store);
    edit('more laptop typing');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(stats.calls).toBe(0);
    expect(saver.status).toBe('conflict');
    expect(saver.unsaved).toBe(true);
    expect(await saved()).toBe('from the phone');
  });

  it('keepMine overwrites theirs, based on their version', async () => {
    const { saver, conflicts, saved } = await conflicted();
    expect(await saver.keepMine(conflicts[0].version)).toBe('saved');
    expect(await saved()).toBe('from the laptop');
    expect(saver.version).toBe(2);
  });

  it('takeTheirs adopts their version; later edits save on top of it', async () => {
    const { saver, conflicts, edit, saved } = await conflicted();
    saver.takeTheirs(conflicts[0].version);
    expect(saver.status).toBe('saved');
    edit('laptop, after taking theirs');
    await saver.flush();
    expect(await saved()).toBe('laptop, after taking theirs');
    expect(saver.version).toBe(2);
  });
});

describe('dispose', () => {
  it('cancels pending saves', async () => {
    const { saver, edit, store } = setup();
    const stats = trackConcurrency(store);
    edit('x');
    saver.dispose();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stats.calls).toBe(0);
  });
});
