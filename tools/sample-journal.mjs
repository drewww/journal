// The made-up sample journal for README screenshots and the demo GIF
// (never real data): this week and last, as seen on Thursday 2026-12-03.

export const NOW = '2026-12-03T17:30:00Z'; // Thu Dec 3, 9:30 am Pacific

let n = 0;
const T = '2026-12-01T00:00:00.000Z';
/** "[ ] task", "[x] done", or a plain note; children as an array. */
function b(label, children = []) {
  let kind = 'note';
  let text = label;
  if (label.startsWith('[ ] ')) { kind = 'open'; text = label.slice(4); }
  if (label.startsWith('[x] ')) { kind = 'done'; text = label.slice(4); }
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return { id: `s${++n}`, kind, text: esc, created: T, updated: T, completed: kind === 'done' ? T : null, children };
}

export const THIS_WEEK = {
  schemaVersion: 1,
  week: '2026-W49',
  days: {
    '2026-12-03': [
      b('[ ] Draft the Q1 planning doc', [
        b('Check notes from staff meeting for potential goals'),
        b('[ ] Merge infra OKR expectations'),
      ]),
      b('[x] Review the onboarding design proposal'),
      b('[ ] Book flights for the offsite'),
      b('Meet with Ella', [
        b('Share feedback from finance about forecasting updates'),
        b('brainstorm potential projects'),
      ]),
      b('[ ] reschedule haircut'),
    ],
    '2026-12-02': [
      b('[x] Share vision doc with eng LT'),
      b('[ ] consider how to resolve auth / services scope disagreement', [
        b('Wants more ownership of the API work'),
        b('Been on migrations for months'),
      ]),

    ],
    '2026-12-01': [
      b('[x] Order groceries'),
      b('[x] School pickup today'),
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

export const WEEKS = { '2026-W49': THIS_WEEK, '2026-W48': LAST_WEEK };
