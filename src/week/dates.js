// Calendar logic. Dates are 'YYYY-MM-DD' strings in the journal's time zone;
// weeks are ISO weeks ('2026-W49'), Monday through Sunday. All arithmetic is
// done on UTC noon so daylight-saving changes can never shift a date.
//
// The time zone is fixed per installation (timeZone in journal.config.json,
// built in by vite.config.js), not taken from the device, so "today" doesn't
// shift when you travel. Tests and local dev use the default.

/* global __TIME_ZONE__ */
export const DEFAULT_TIME_ZONE = 'America/Los_Angeles';
const TZ = typeof __TIME_ZONE__ === 'string' ? __TIME_ZONE__ : DEFAULT_TIME_ZONE;

const DAY = 864e5;
const toUTC = (date) => Date.parse(`${date}T12:00:00Z`);
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Today's date in the journal's time zone. */
export function todayDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);
}

export function addDays(date, n) {
  return fromUTC(toUTC(date) + n * DAY);
}

/** 0 = Monday … 6 = Sunday. */
export function weekday(date) {
  return (new Date(toUTC(date)).getUTCDay() + 6) % 7;
}

const WEEK_ID = /^(\d{4})-W(\d{2})$/;

export function isWeekId(s) {
  const m = WEEK_ID.exec(s ?? '');
  if (!m) return false;
  const w = Number(m[2]);
  return w >= 1 && w <= weeksInYear(Number(m[1]));
}

/** ISO week id of a date: the week's Thursday decides the year. */
export function weekIdOf(date) {
  const thursday = addDays(date, 3 - weekday(date));
  const year = Number(thursday.slice(0, 4));
  const week = 1 + Math.floor((toUTC(thursday) - toUTC(mondayOfWeek1(year))) / (7 * DAY));
  return `${year}-W${String(week).padStart(2, '0')}`;
}

function mondayOfWeek1(year) {
  const jan4 = `${year}-01-04`; // always in week 1
  return addDays(jan4, -weekday(jan4));
}

function weeksInYear(year) {
  return weekIdOf(`${year}-12-28`).endsWith('W53') ? 53 : 52; // Dec 28 is always in the last week
}

export function mondayOf(weekId) {
  const [, y, w] = WEEK_ID.exec(weekId);
  return addDays(mondayOfWeek1(Number(y)), (Number(w) - 1) * 7);
}

/** Monday … Sunday of a week. */
export function weekDates(weekId) {
  const monday = mondayOf(weekId);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function shiftWeek(weekId, n) {
  return weekIdOf(addDays(mondayOf(weekId), 7 * n));
}

/** Negative if a is earlier than b. */
export function compareWeeks(a, b) {
  return mondayOf(a) < mondayOf(b) ? -1 : mondayOf(a) > mondayOf(b) ? 1 : 0;
}

/**
 * The days a week page shows, newest first:
 *  - the current week: today back to Monday (no empty future days)
 *  - next week: just Monday, where bullets pushed to next week land
 *  - any past week: all seven days
 *  - plus any day that has content, wherever it falls.
 */
export function daysToShow(weekId, today, datesWithContent = []) {
  const all = weekDates(weekId);
  const order = compareWeeks(weekId, weekIdOf(today));
  const base = order === 0 ? all.filter((d) => d <= today) : order > 0 ? [all[0]] : all;
  const shown = new Set([...base, ...datesWithContent.filter((d) => all.includes(d))]);
  return [...shown].sort().reverse();
}

export function formatDayHeader(date) {
  return new Date(toUTC(date)).toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

/** e.g. "Nov 30 – Dec 6, 2026" */
export function formatWeekRange(weekId) {
  const days = weekDates(weekId);
  const fmt = (d, opts) => new Date(toUTC(d)).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
  const sameMonth = days[0].slice(5, 7) === days[6].slice(5, 7);
  const start = fmt(days[0], { month: 'short', day: 'numeric' });
  const end = fmt(days[6], sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' });
  return `${start} – ${end}, ${days[6].slice(0, 4)}`;
}

/** e.g. "Wed, Dec 2"; with the year if it isn't `today`'s: "Wed, Dec 2, 2025" */
export function formatShortDate(date, today) {
  return new Date(toUTC(date)).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  });
}
