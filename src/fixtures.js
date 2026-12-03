// Seed data for the prototype (prototype.md §2): three days ending today.
//   today       – mixed kinds, a long wrapping bullet, nesting to depth 6
//   yesterday   – empty
//   2 days ago  – a busy ~50-bullet day
// Plus a synthetic ~300-bullet week for the performance check (T13).

import { randomId } from './editor/ids.js';
import { escapeText, SCHEMA_VERSION } from './week/serialize.js';
import { todayPT, addDays, isoWeekId } from './week/dates.js';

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
        Bullet journal "migration" is the opposite of what I want
          Things should fall off unless I rewrite them
[ ] Order birthday present for Mom
  Ideas
    Gardening book
    The good olive oil
[ ] Call the bank re: wire transfer < $10k & limits
`;

const BUSY = Array.from({ length: 12 }, (_, i) => `
[${i % 3 === 0 ? 'x' : ' '}] Meeting ${i + 1}: ${['standup', '1:1 with Priya', 'design review', 'hiring sync'][i % 4]}
  ${['Discussed rollout timeline', 'Agreed to cut scope on the export feature', 'Need a decision by Friday', 'Followups below'][i % 4]}
    [ ] Follow up with ${['Alex', 'Jordan', 'Kim', 'Lee'][i % 4]}
  Notes: ${'lorem ipsum dolor sit amet '.repeat((i % 3) + 1).trim()}
`).join('\n');

export function fixtureWeek(today = todayPT()) {
  const at = (date) => `${date}T16:00:00.000Z`;
  const d0 = today;
  const d1 = addDays(today, -1);
  const d2 = addDays(today, -2);
  return {
    schemaVersion: SCHEMA_VERSION,
    week: isoWeekId(today),
    days: {
      [d2]: nodes(BUSY, at(d2)),
      [d1]: [],
      [d0]: nodes(TODAY, at(d0)),
    },
  };
}

/** ~300 bullets over 7 days, for T13. */
export function perfWeek(today = todayPT()) {
  const days = {};
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, -i);
    days[date] = nodes(BUSY + BUSY.slice(0, 120), `${date}T16:00:00.000Z`);
  }
  return { schemaVersion: SCHEMA_VERSION, week: isoWeekId(today), days };
}
