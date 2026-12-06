// The storage interface every backend implements: memory.js (dev and tests)
// and http.js (the server).
// This file is documentation; the contract tests (tests/storage-contract.js)
// are the executable definition.
//
//   getWeek(id: WeekId) → Promise<{ doc: WeekDoc | null, version: number }>
//       version 0 and doc null = never saved.
//
//   putWeek(id: WeekId, doc: WeekDoc, baseVersion: number)
//       → Promise<{ ok: true, version: number }>
//       | Promise<{ ok: false, conflict: true, doc: WeekDoc | null, version: number }>
//       Optimistic concurrency (docs/thinking/design.md C2): the write succeeds only if
//       baseVersion is the stored version; otherwise nothing is written and the
//       current doc + version come back. Invalid docs reject (InvalidWeekError).
//
//   listWeeks() → Promise<Array<{ id, version, updatedAt }>>   newest week first
//
//   getWeeks(ids: WeekId[]) → Promise<Array<{ id, doc: WeekDoc | null, version }>>
//       Several weeks at once (search and export load them all), in the
//       order asked; unsaved ones as in getWeek.
//
// Network or server failures reject with an Error; callers retry.
// Backends never share object references with callers (they copy).

export {};
