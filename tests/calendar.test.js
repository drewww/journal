import { describe, it, expect } from 'vitest';
import { calendarRows, monthOfWeek, weeksBetween, relativeWeek, describeDay, describeWeek } from '../src/week/calendar.js';

const TODAY = '2026-12-02'; // a Wednesday, in 2026-W49 (Nov 30 – Dec 6)
const rows = calendarRows({ today: TODAY });
const row = (month) => rows.find((r) => r.month === month);
const mondays = (month) => row(month).weeks.map((w) => w.monday.slice(5));

describe('monthOfWeek: the month of the Thursday', () => {
  it('puts a week that spans two months where most of its days are', () => {
    expect(monthOfWeek('2026-W49')).toBe('2026-12'); // Nov 30 – Dec 6
    expect(monthOfWeek('2026-W40')).toBe('2026-10'); // Sep 28 – Oct 4
    expect(monthOfWeek('2026-W53')).toBe('2026-12'); // Dec 28 – Jan 3
  });
});

describe('calendarRows', () => {
  it('rows are months, in order, with their weeks', () => {
    expect(mondays('2026-09')).toEqual(['08-31', '09-07', '09-14', '09-21']);
    expect(mondays('2026-10')).toEqual(['09-28', '10-05', '10-12', '10-19', '10-26']);
    expect(mondays('2026-12')).toEqual(['11-30', '12-07', '12-14', '12-21', '12-28']);
    expect(mondays('2027-01')).toEqual(['01-04', '01-11', '01-18', '01-25']);
    expect(row('2027-02').label).toBe('Feb');
    expect(row('2027-02').year).toBe(2027);
  });

  it('runs about a year back and three months ahead, in whole months', () => {
    expect(rows[0].month).toBe('2025-12');
    expect(rows.at(-1).month).toBe('2027-03');
    const ids = rows.flatMap((r) => r.weeks.map((w) => w.id));
    expect(ids).toContain('2025-W49');
    expect(ids).toContain('2027-W10'); // 13 weeks ahead
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < ids.length; i++) expect(weeksBetween(ids[i - 1], ids[i])).toBe(1);
  });

  it('reaches back further when there is older writing', () => {
    expect(calendarRows({ today: TODAY, earliest: '2024-W20' })[0].month).toBe('2024-05');
  });

  it('marks where the 1st falls, and which days are the other month', () => {
    const w49 = row('2026-12').weeks[0]; // Mon Nov 30, the 1st is Tuesday
    expect(w49.split).toBe(1);
    expect(w49.other).toEqual([0, 1]); // Monday is November
    const w53 = row('2026-12').weeks.at(-1); // Mon Dec 28, the 1st is Friday
    expect(w53.split).toBe(4);
    expect(w53.other).toEqual([4, 7]); // Fri–Sun are January
    expect(row('2026-12').weeks[1].split).toBeNull();
  });

  it('a month that starts on a Monday has no split', () => {
    const feb = calendarRows({ today: '2027-01-15' }).find((r) => r.month === '2027-02');
    expect(feb.weeks[0].monday).toBe('2027-02-01');
    expect(feb.weeks[0].split).toBeNull();
    expect(feb.weeks).toHaveLength(4);
  });
});

describe('describing dates', () => {
  it('counts weeks', () => {
    expect(weeksBetween('2026-W49', '2026-W52')).toBe(3);
    expect(weeksBetween('2026-W49', '2027-W01')).toBe(5); // across W53
    expect(weeksBetween('2026-W49', '2026-W45')).toBe(-4);
    expect([0, 1, -1, 3, -5].map(relativeWeek)).toEqual(['this week', 'next week', 'last week', '3 weeks from now', '5 weeks ago']);
  });

  it('reads out a day', () => {
    expect(describeDay('2026-12-23', TODAY)).toBe('Wed, Dec 23 · 3 weeks from now');
    expect(describeDay('2026-12-02', TODAY)).toBe('Wed, Dec 2 · today');
    expect(describeDay('2026-12-03', TODAY)).toBe('Thu, Dec 3 · tomorrow');
    expect(describeDay('2026-11-30', TODAY)).toBe('Mon, Nov 30 · this week');
    expect(describeDay('2026-11-25', TODAY)).toBe('Wed, Nov 25 · last week');
  });

  it('reads out a week, with the year when it is not this year', () => {
    expect(describeWeek('2026-W52', TODAY)).toBe('Week of Dec 21 · 3 weeks from now');
    expect(describeWeek('2027-W02', TODAY)).toBe('Week of Jan 11, 2027 · 6 weeks from now');
  });
});
