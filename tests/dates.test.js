import { describe, it, expect } from 'vitest';
import {
  todayDate, addDays, weekday, weekIdOf, mondayOf, weekDates, shiftWeek, compareWeeks,
  daysToShow, isWeekId, formatWeekRange,
} from '../src/week/dates.js';

describe('todayDate', () => {
  it('uses Pacific time, not UTC (PST, UTC-8)', () => {
    expect(todayDate(new Date('2026-12-03T07:59:00Z'))).toBe('2026-12-02');
    expect(todayDate(new Date('2026-12-03T08:00:00Z'))).toBe('2026-12-03');
  });

  it('follows daylight saving (PDT, UTC-7)', () => {
    expect(todayDate(new Date('2026-07-04T06:59:00Z'))).toBe('2026-07-03');
    expect(todayDate(new Date('2026-07-04T07:00:00Z'))).toBe('2026-07-04');
  });

  it('is right across the spring-forward and fall-back nights', () => {
    // 2026-03-08: clocks jump 2:00 → 3:00 PST→PDT.
    expect(todayDate(new Date('2026-03-08T07:59:00Z'))).toBe('2026-03-07'); // 23:59 PST
    expect(todayDate(new Date('2026-03-08T08:00:00Z'))).toBe('2026-03-08'); // 00:00 PST
    expect(todayDate(new Date('2026-03-09T06:59:00Z'))).toBe('2026-03-08'); // 23:59 PDT
    expect(todayDate(new Date('2026-03-09T07:00:00Z'))).toBe('2026-03-09'); // 00:00 PDT
    // 2026-11-01: clocks fall back 2:00 → 1:00 PDT→PST; that day has 25 hours.
    expect(todayDate(new Date('2026-11-01T07:00:00Z'))).toBe('2026-11-01'); // 00:00 PDT
    expect(todayDate(new Date('2026-11-02T07:59:00Z'))).toBe('2026-11-01'); // 23:59 PST
    expect(todayDate(new Date('2026-11-02T08:00:00Z'))).toBe('2026-11-02');
  });
});

describe('date arithmetic', () => {
  it('adds days across months, years and DST changes without drifting', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29'); // leap year
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addDays('2026-11-02', -2)).toBe('2026-10-31');
  });

  it('numbers weekdays Monday = 0', () => {
    expect(weekday('2026-11-30')).toBe(0); // Monday
    expect(weekday('2026-12-06')).toBe(6); // Sunday
  });
});

describe('ISO weeks', () => {
  it('identifies ordinary weeks', () => {
    expect(weekIdOf('2026-11-30')).toBe('2026-W49');
    expect(weekIdOf('2026-12-02')).toBe('2026-W49');
    expect(weekIdOf('2026-12-06')).toBe('2026-W49'); // Sunday is still the same week
    expect(weekIdOf('2026-12-07')).toBe('2026-W50');
  });

  it('handles weeks that straddle New Year (the Thursday decides)', () => {
    // 2026 starts on a Thursday, so it has 53 ISO weeks.
    expect(weekIdOf('2026-01-01')).toBe('2026-W01');
    expect(weekIdOf('2025-12-29')).toBe('2026-W01');
    expect(weekIdOf('2026-12-31')).toBe('2026-W53');
    expect(weekIdOf('2027-01-03')).toBe('2026-W53');
    expect(weekIdOf('2027-01-04')).toBe('2027-W01');
    // 2024-12-30 (Monday) belongs to 2025's first week.
    expect(weekIdOf('2024-12-30')).toBe('2025-W01');
  });

  it('round-trips week → Monday → week', () => {
    for (let d = '2025-12-01'; d < '2028-01-31'; d = addDays(d, 1)) {
      const id = weekIdOf(d);
      expect(weekday(mondayOf(id))).toBe(0);
      expect(weekIdOf(mondayOf(id))).toBe(id);
      expect(weekDates(id)).toContain(d);
    }
  });

  it('lists Monday through Sunday', () => {
    expect(weekDates('2026-W53')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
  });

  it('steps between weeks, including into and out of week 53', () => {
    expect(shiftWeek('2026-W52', 1)).toBe('2026-W53');
    expect(shiftWeek('2026-W53', 1)).toBe('2027-W01');
    expect(shiftWeek('2027-W01', -1)).toBe('2026-W53');
    expect(shiftWeek('2025-W52', 1)).toBe('2026-W01'); // 2025 has 52 weeks
    expect(shiftWeek('2026-W49', -52)).toBe('2025-W49');
  });

  it('compares weeks chronologically across years', () => {
    expect(compareWeeks('2026-W53', '2027-W01')).toBe(-1);
    expect(compareWeeks('2027-W01', '2026-W53')).toBe(1);
    expect(compareWeeks('2026-W49', '2026-W49')).toBe(0);
  });

  it('validates week ids', () => {
    expect(isWeekId('2026-W53')).toBe(true);
    expect(isWeekId('2025-W53')).toBe(false); // 2025 has only 52
    expect(isWeekId('2026-W00')).toBe(false);
    expect(isWeekId('2026-W5')).toBe(false);
    expect(isWeekId('banana')).toBe(false);
    expect(isWeekId(undefined)).toBe(false);
  });

  it('formats a week range', () => {
    expect(formatWeekRange('2026-W49')).toBe('Nov 30 – Dec 6, 2026');
    expect(formatWeekRange('2026-W50')).toBe('Dec 7 – 13, 2026');
    expect(formatWeekRange('2026-W53')).toBe('Dec 28 – Jan 3, 2027');
  });
});

describe('daysToShow', () => {
  it('current week: today back to Monday, newest first', () => {
    expect(daysToShow('2026-W49', '2026-12-03')).toEqual(['2026-12-03', '2026-12-02', '2026-12-01', '2026-11-30']);
  });

  it('on Monday, the current week is just today', () => {
    expect(daysToShow('2026-W50', '2026-12-07')).toEqual(['2026-12-07']);
  });

  it('past weeks show all seven days', () => {
    expect(daysToShow('2026-W48', '2026-12-03')).toHaveLength(7);
    expect(daysToShow('2026-W48', '2026-12-03')[0]).toBe('2026-11-29'); // Sunday first
  });

  it('next week: just Monday (where pushed bullets land), plus days with content', () => {
    expect(daysToShow('2026-W50', '2026-12-03')).toEqual(['2026-12-07']);
    expect(daysToShow('2026-W50', '2026-12-03', ['2026-12-09'])).toEqual(['2026-12-09', '2026-12-07']);
  });

  it('always shows a day that has content, even a "future" one', () => {
    expect(daysToShow('2026-W49', '2026-12-01', ['2026-12-04'])).toEqual(['2026-12-04', '2026-12-01', '2026-11-30']);
  });

  it('ignores content dates outside the week', () => {
    expect(daysToShow('2026-W49', '2026-11-30', ['2026-12-25'])).toEqual(['2026-11-30']);
  });
});
