// The people API (docs/thinking/people.md): the server side of the storage
// interface's listPeople / addPerson (src/storage/interface.js).
//
//   GET /api/people        → [person]  every row, every column, by name
//   PUT /api/people/:id    { name } → { created: true | false }
//                            creates the person; an existing id is left as
//                            it is (so sending the same new person twice is
//                            harmless)
//                          | 400 { error, problems }
//
// Changing or removing people is done outside the app (server/tools/people.mjs).

import { validateNewPerson, rowToPerson, byName } from '../../src/people/people.js';

const bad = (error, extra = {}) => Response.json({ error, ...extra }, { status: 400 });

export async function listPeople(env) {
  const { results } = await env.DB.prepare('SELECT * FROM people').all();
  return Response.json(results.map(rowToPerson).sort(byName));
}

export async function addPerson(env, id, request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return bad('body must be JSON');
  }
  const person = { id, name: body?.name };
  const problems = validateNewPerson(person);
  if (problems.length) return bad('invalid person', { problems });
  const now = new Date().toISOString();
  const result = await env.DB.prepare('INSERT INTO people (id, name, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING')
    .bind(id, person.name.trim(), now, now).run();
  return Response.json({ created: result.meta.changes === 1 });
}
