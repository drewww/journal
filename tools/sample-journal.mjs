// The made-up sample journal for README screenshots and the demo GIF
// (never real data): this week and last, as seen on Thursday 2026-12-03,
// plus some older weeks for the calendar.

export const NOW = '2026-12-03T17:30:00Z'; // Thu Dec 3, 9:30 am Pacific

let n = 0;
const T = '2026-12-01T00:00:00.000Z';
/**
 * "[ ] task", "[x] done", or a plain note; children as an array. The text
 * may have **bold**, _italic_ and [links](https://…). `collapsed` folds the
 * children away.
 */
function b(label, children = [], { collapsed = false } = {}) {
  let kind = 'note';
  let text = label;
  if (label.startsWith('[ ] ')) { kind = 'open'; text = label.slice(4); }
  if (label.startsWith('[x] ')) { kind = 'done'; text = label.slice(4); }
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])_(.+?)_(?=[\s).,!?]|$)/g, '$1<em>$2</em>');
  const node = { id: `s${++n}`, kind, text: esc, created: T, updated: T, completed: kind === 'done' ? T : null };
  if (collapsed) node.collapsed = true;
  return { ...node, children };
}

export const THIS_WEEK = {
  schemaVersion: 1,
  week: '2026-W49',
  days: {
    '2026-12-03': [
      b('[ ] Draft the Q1 planning doc, **due Friday**', [
        b('[ ] Merge infra OKR expectations'),
      ]),
      b('[x] Review the onboarding design proposal'),
      b('[ ] Book flights for the [offsite](https://example.com/offsite)'),
    ],
    '2026-12-02': [
      b('[ ] consider how to resolve auth / services scope disagreement', [
        b('Wants _more ownership_ of the API work'),
        b('Been on migrations for months'),
      ]),
      b('[x] Share vision doc with eng LT'),
    ],
    '2026-12-01': [
      b('Meet with Ella', [
        b('Share feedback from finance about forecasting updates'),
        b('brainstorm potential projects'),
      ], { collapsed: true }),
      b('[x] Order groceries'),
      b('[x] School pickup today'),
      b('[ ] reschedule haircut'),
      b('Idea: change to async slack standup'),
    ],
    '2026-11-30': [
      b('[x] Send team note', [
        b('Focus: planning doc, offsite logistics, hiring loop'),
      ]),
    ],
  },
};

export const LAST_WEEK = {
  schemaVersion: 1,
  week: '2026-W48',
  days: {
    '2026-11-29': [b('[x] Long run, 10k'), b('Slow week ahead. Good time to finally write things down.')],
    '2026-11-28': [b('[x] Farmers market'), b('[ ] Fix the bike brakes', [b('Pads are fine, it’s the cable')])],
    '2026-11-27': [b('[x] Send the offsite agenda'), b('[ ] Clean out the garage')],
    '2026-11-26': [b('Thanksgiving: quiet day, long walk')],
    '2026-11-24': [
      b('[x] Quarterly numbers to finance'),
      b('[x] Draft the hiring plan', [b('Two engineers, one designer'), b('[x] Share with the leads')]),
      b('[ ] Try the new standup format'),
    ],
    '2026-11-23': [b('[x] Plan the week'), b('[x] Car service')],
  },
};

// Older weeks, only for the calendar's shape (it never shows their text):
// made-up bullets of varied lengths, a few weeks left empty (a vacation).
const POOL = [
  '[x] 1:1s', '[x] Review hiring loop feedback', '[ ] Draft the quarterly update',
  'Notes from the planning meeting: keep scope small, ship the beta before the holidays',
  '[x] Dentist', '[x] Pay the water bill', '[ ] Read the infra proposal',
  'Idea: a shared doc for team wins', '[x] Interview: backend candidate',
  '[x] Lunch with the design team', '[ ] Write up the retro', 'Quiet day',
];
const EMPTY = new Set([8, 9]); // weeks back from this one
function olderWeek(back) {
  const monday = new Date(Date.UTC(2026, 10, 30 - 7 * back)); // Mon Nov 30 minus `back` weeks
  const days = {};
  for (let d = 0; d < 7; d++) {
    const r = (back * 7 + d * 3) % 11;
    if (r > 6 && d < 5) continue; // some days blank
    if (d >= 5 && r % 2) continue; // most weekends blank
    const count = 1 + (r % 4);
    const date = new Date(monday.getTime() + d * 864e5).toISOString().slice(0, 10);
    days[date] = Array.from({ length: count }, (_, i) => {
      const label = POOL[(back * 5 + d * 2 + i) % POOL.length];
      return i === 0 && r % 3 === 0 ? b(label, [b(POOL[(r + i + 3) % POOL.length].replace(/^\[.\] /, ''))]) : b(label);
    });
  }
  return days;
}
function isoWeek(back) {
  const n = 49 - back; // all in 2026, which has 53 weeks
  return `2026-W${String(n).padStart(2, '0')}`;
}
const OLDER = {};
for (let back = 2; back <= 14; back++) {
  if (EMPTY.has(back)) continue;
  OLDER[isoWeek(back)] = { schemaVersion: 1, week: isoWeek(back), days: olderWeek(back) };
}

export const WEEKS = { '2026-W49': THIS_WEEK, '2026-W48': LAST_WEEK, ...OLDER };
