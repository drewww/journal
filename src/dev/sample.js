// Sample data for dev mode (until the server exists, M3) and the perf check.
// Each returns { [weekId]: weekDoc }, ready to seed a memory store.

import { randomId } from '../editor/ids.js';
import { escapeText } from '../week/serialize.js';
import { SCHEMA_VERSION } from '../week/format.js';
import { addDays, weekIdOf, weekDates } from '../week/dates.js';

/** Indented outline → stored nodes. "[ ] " open, "[x] " done, else note. */
function nodes(src, created) {
  const lines = src.split('\n').filter((l) => l.trim());
  const base = Math.min(...lines.map((l) => l.match(/^ */)[0].length));
  const roots = [];
  const stack = [];
  for (const line of lines) {
    const depth = (line.match(/^ */)[0].length - base) / 2;
    let text = line.trim();
    let kind = 'note';
    if (text.startsWith('[ ] ')) { kind = 'open'; text = text.slice(4); }
    else if (text.startsWith('[x] ')) { kind = 'done'; text = text.slice(4); }
    const node = {
      id: randomId(), kind, text: escapeText(text), created, updated: created,
      completed: kind === 'done' ? created : null, children: [],
    };
    if (depth === 0) roots.push(node);
    else stack[depth - 1].children.push(node);
    stack.length = depth;
    stack.push(node);
  }
  return roots;
}

const TODAY = `
[ ] Draft the Q1 planning doc
  Sections: goals, staffing, the three bets, open risks
  [ ] Get numbers from finance
  [x] Re-read last quarter's retro
[x] Dentist — moved to Thursday 3pm
[ ] Reply to Sam about the offsite
Thinking about the notes app: the main thing I want is that it opens to this week and stays out of the way. Everything else — search, formatting, history — is secondary to it being fast and calm to write into, on any device, without thinking about where things are filed.
  Why weekly pages?
    A day is too small to see patterns; a month is too big to hold in your head
      Paper journals got this right
[ ] Order birthday present for Mom
  Ideas
    Gardening book
    The good olive oil
`;

const BUSY = Array.from({ length: 12 }, (_, i) => `
[${i % 3 === 0 ? 'x' : ' '}] Meeting ${i + 1}: ${['standup', '1:1 with Priya', 'design review', 'hiring sync'][i % 4]}
  ${['Discussed rollout timeline', 'Agreed to cut scope on the export feature', 'Need a decision by Friday', 'Followups below'][i % 4]}
    [ ] Follow up with ${['Alex', 'Jordan', 'Kim', 'Lee'][i % 4]}
  Notes: ${'lorem ipsum dolor sit amet '.repeat((i % 3) + 1).trim()}
`).join('\n');

/** Put day contents into the right week docs. */
function byWeek(days) {
  const weeks = {};
  for (const [date, content] of Object.entries(days)) {
    const id = weekIdOf(date);
    weeks[id] ??= { schemaVersion: SCHEMA_VERSION, week: id, days: {} };
    if (content.length) weeks[id].days[date] = content;
  }
  return weeks;
}

/** Today (mixed, deep nesting, long wrap), two days ago (busy), and something last week. */
export function sampleWeeks(today) {
  const at = (date) => `${date}T16:00:00.000Z`;
  const twoAgo = addDays(today, -2);
  const lastWeek = addDays(today, -7);
  return byWeek({
    [today]: nodes(TODAY, at(today)),
    [twoAgo]: nodes(BUSY, at(twoAgo)),
    [lastWeek]: nodes('[x] Something from last week\n  with a note', at(lastWeek)),
  });
}

/** ~370 bullets: every day of the current week, for the perf check (T13). */
export function perfWeeks(today) {
  const days = {};
  for (const date of weekDates(weekIdOf(today))) days[date] = nodes(BUSY + BUSY.slice(0, 120), `${date}T16:00:00.000Z`);
  return byWeek(days);
}
