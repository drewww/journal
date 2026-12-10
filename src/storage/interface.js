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
//       Optimistic concurrency: the write succeeds only if
//       baseVersion is the stored version; otherwise nothing is written and the
//       current doc + version come back. Invalid docs reject (InvalidWeekError).
//
//   listWeeks() → Promise<Array<{ id, version, updatedAt }>>   newest week first
//
//   listPeople() → Promise<Array<person>>   by name, ignoring case
//       person = { id, name, createdAt, updatedAt, mergedInto, …later columns }
//       (src/people/people.js)
//
//   addPerson({ id, name }) → Promise<{ created: boolean }>
//       Creates a person. An id that already exists is left as it is
//       (created: false), so sending the same new person twice is harmless.
//       Invalid ones reject (InvalidPersonError).
//
//   getWeeks(ids: WeekId[]) → Promise<Array<{ id, doc: WeekDoc | null, version }>>
//       Several weeks at once (search and export load them all), in the
//       order asked; unsaved ones as in getWeek.
//
// Network or server failures reject with an Error; callers retry.
// Backends never share object references with callers (they copy).

export {};
