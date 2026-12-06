// The calendar's layout (docs/thinking/calendar.md): months as rows, weeks as tiles.
// Pure date logic, no DOM; ui/calendar.js draws it.
//
// A week sits in the row of the month that holds its Thursday (the ISO rule
// weekIdOf uses), so each row has most of each of its weeks' days. A week
// that spans two months knows where the 1st falls (`split`, 1–6 = Tue–Sun)
// and which of its days belong to the other month (`other`, [from, to)).

import { addDays, weekIdOf, mondayOf, shiftWeek, compareWeeks, weekDates } from './dates.js';

export const BACK_WEEKS = 52;  // about 12 months back (further if there's writing further back)
export const AHEAD_WEEKS = 13; // about 3 months ahead

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 864e5;
const utc = (date) => Date.parse(`${date}T12:00:00Z`);

/** 'YYYY-MM' of the month a week's row belongs to: the month of its Thursday. */
export function monthOfWeek(weekId) {
  return addDays(mondayOf(weekId), 3).slice(0, 7);
}

/**
 * Rows of week tiles, oldest first, in whole months: from about `back` weeks
 * before this week (or `earliest`, if that's older) to `ahead` weeks after.
 *   [{ month: '2026-12', year: 2026, label: 'Dec', weeks: [tile] }]
 *   tile = { id, monday, days: [7 dates], split: 1–6 | null, other: [from, to) | null }
 */
export function calendarRows({ today, earliest = null, back = BACK_WEEKS, ahead = AHEAD_WEEKS }) {
  const current = weekIdOf(today);
  let first = shiftWeek(current, -back);
  if (earliest && compareWeeks(earliest, first) < 0) first = earliest;
  let last = shiftWeek(current, ahead);
  while (monthOfWeek(shiftWeek(first, -1)) === monthOfWeek(first)) first = shiftWeek(first, -1);
  while (monthOfWeek(shiftWeek(last, 1)) === monthOfWeek(last)) last = shiftWeek(last, 1);

  const rows = [];
  for (let id = first; compareWeeks(id, last) <= 0; id = shiftWeek(id, 1)) {
    const month = monthOfWeek(id);
    let row = rows.at(-1);
    if (row?.month !== month) {
      row = { month, year: Number(month.slice(0, 4)), label: MONTHS[Number(month.slice(5)) - 1], weeks: [] };
      rows.push(row);
    }
    row.weeks.push(tile(id, month));
  }
  return rows;
}

function tile(id, month) {
  const days = weekDates(id);
  const i = days.findIndex((d) => d.endsWith('-01'));
  const split = i > 0 ? i : null; // a Monday the 1st doesn't split the week
  // The other month's days: before the 1st if the 1st starts this row's
  // month, otherwise from the 1st on (the next month begins Fri–Sun).
  const other = split === null ? null : days[split].startsWith(month) ? [0, split] : [split, 7];
  return { id, monday: days[0], days, split, other };
}

/** Whole weeks from week `a` to week `b` (negative if b is earlier). */
export function weeksBetween(a, b) {
  return Math.round((utc(mondayOf(b)) - utc(mondayOf(a))) / (7 * DAY));
}

/** "this week", "next week", "last week", "3 weeks from now", "5 weeks ago". */
export function relativeWeek(n) {
  if (n === 0) return 'this week';
  if (n === 1) return 'next week';
  if (n === -1) return 'last week';
  return n > 0 ? `${n} weeks from now` : `${-n} weeks ago`;
}

const fmt = (date, opts) => new Date(utc(date)).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });

/** e.g. "Wed, Dec 23 · 3 weeks from now" (or "· today", "· tomorrow", "· yesterday"). */
export function describeDay(date, today) {
  const near = { 0: 'today', 1: 'tomorrow', [-1]: 'yesterday' }[Math.round((utc(date) - utc(today)) / DAY)];
  const rel = near ?? relativeWeek(weeksBetween(weekIdOf(today), weekIdOf(date)));
  return `${fmt(date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${rel}`;
}

/** e.g. "Week of Dec 21 · 3 weeks from now". */
export function describeWeek(weekId, today) {
  const year = mondayOf(weekId).slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' };
  return `Week of ${fmt(mondayOf(weekId), { month: 'short', day: 'numeric', ...year })} · ${relativeWeek(weeksBetween(weekIdOf(today), weekId))}`;
}
