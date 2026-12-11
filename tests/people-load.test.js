import { describe, it, expect } from 'vitest';
import { parseTable, planLoad, loadSQL, describePlan } from '../server/tools/people-load.mjs';

const COLUMNS = ['id', 'name', 'created_at', 'updated_at', 'merged_into'];
const WITH_DETAILS = [...COLUMNS, 'nickname', 'title', 'email'];
const T = '2026-12-01T00:00:00.000Z';
const row = (id, name, extra = {}) => ({ id, name, created_at: T, updated_at: T, merged_into: null, ...extra });
let n = 0;
const plan = (text, existing = [], columns = WITH_DETAILS) =>
  planLoad({ text, columns, existing, now: 'NOW', newId: () => `p_new${String(++n).padStart(6, '0')}` });

describe('parsing a sheet', () => {
  it('reads CSV with quoted cells, doubled quotes and line breaks in quotes', () => {
    expect(parseTable('Name,Title\r\n"Lee, Sam","The ""PM"""\n"Ada\nNg",\n')).toEqual({
      headers: ['Name', 'Title'],
      rows: [['Lee, Sam', 'The "PM"'], ['Ada\nNg', '']],
    });
  });

  it('reads TSV (cells copied from a spreadsheet), skips blank lines, drops a BOM', () => {
    expect(parseTable('﻿Name\tTeam\nElla Martinez\tPlatform\n\n\t\nSam Lee\t\n')).toEqual({
      headers: ['Name', 'Team'],
      rows: [['Ella Martinez', 'Platform'], ['Sam Lee', '']],
    });
  });
});

describe('planning a load', () => {
  it('needs a Name column; matches headers to columns ignoring case and spaces; lists the rest', () => {
    expect(() => plan('Person,Title\nElla,PM')).toThrow('The sheet needs a "Name" column, or "First name" and "Last name". Its headers: Person, Title');
    const p = plan('Full Name,NICK NAME,Job Title,Title,Manager\nElla Martinez,Ella,x,Staff Engineer,Sam');
    expect(p.loaded).toEqual(['name', 'nickname', 'title']);
    expect(p.ignored).toEqual(['Job Title', 'Manager']);
    expect(p.added).toEqual([{ id: expect.stringMatching(/^p_new/), name: 'Ella Martinez', nickname: 'Ella', title: 'Staff Engineer' }]);
  });

  it('no Name column: first and last names make it', () => {
    const p = plan('First Name,Last Name,Title\nElla,Martinez,PM\nCher,,Singer\n,Lee,\n');
    expect(p.loaded).toEqual(['name', 'title']);
    expect(p.ignored).toEqual([]);
    expect(p.added.map((a) => [a.name, a.title])).toEqual([['Ella Martinez', 'PM'], ['Cher', 'Singer']]);
    expect(p.skipped).toEqual([{ line: 4, reason: 'no name' }]); // a last name alone isn't enough
    expect(() => plan('Surname\nLee')).toThrow('"First name" and "Last name"');
  });

  it('loading the same sheet again changes nothing', () => {
    const existing = [row('p_ella000001', 'Ella Martinez', { title: 'Staff Engineer' }), row('p_sam0000001', 'Sam Lee')];
    const p = plan('Name,Title\nElla Martinez,Staff Engineer\nsam lee,\n', existing);
    expect(p.added).toEqual([]);
    expect(p.updated).toEqual([]);
    expect(p.unchanged.map((u) => u.id)).toEqual(['p_ella000001', 'p_sam0000001']);
    expect(loadSQL(p)).toBe('');
  });

  it('updates by name (ignoring case, and keeping its case), and never blanks a value with an empty cell', () => {
    const existing = [row('p_ella000001', 'Ella Martinez', { title: 'Engineer', nickname: 'Ella' })];
    const p = plan('Name,Title,Nickname\nella martinez,Staff Engineer,\n', existing);
    expect(p.updated).toEqual([{
      id: 'p_ella000001', name: 'Ella Martinez', how: 'name', changes: { title: ['Engineer', 'Staff Engineer'] },
    }]);
  });

  it('matches by email first, so a renamed person is still the same person', () => {
    const existing = [row('p_kim0000001', 'Kim Park', { email: 'kim@example.com' })];
    const p = plan('Name,Email\nKim Park-Lee,KIM@example.com\n', existing);
    expect(p.updated).toEqual([{ id: 'p_kim0000001', name: 'Kim Park', how: 'email', changes: { name: ['Kim Park', 'Kim Park-Lee'], email: ['kim@example.com', 'KIM@example.com'] } }]);
    expect(p.added).toEqual([]);
  });

  it('fills in someone made in the app with only a first name, when exactly one row fits', () => {
    const existing = [row('p_priya00001', 'Priya'), row('p_sam0000001', 'Sam'), row('p_jo00000001', 'Jo')];
    const p = plan('Name\nPriya Shah\nSam Lee\nSam Ortiz\nJordan Fox\n', existing);
    expect(p.updated).toEqual([{ id: 'p_priya00001', name: 'Priya', how: 'first name', changes: { name: ['Priya', 'Priya Shah'] } }]);
    // Two Sams in the sheet: can't tell, so both are new and "Sam" is left alone. "Jo" isn't "Jordan".
    expect(p.added.map((a) => a.name)).toEqual(['Sam Lee', 'Sam Ortiz', 'Jordan Fox']);
  });

  it('skips rows with no name and repeats within the sheet; never matches a merged row', () => {
    const existing = [row('p_old0000001', 'Ada Ng', { merged_into: 'p_ada0000001' }), row('p_ada0000001', 'Ada Ng-Smith')];
    const p = plan('Name,Title\n,PM\nAda Ng,Lead\nada ng,Lead\n', existing);
    expect(p.skipped).toEqual([{ line: 2, reason: 'no name' }, { line: 4, reason: '"ada ng" is already in the sheet' }]);
    expect(p.added.map((a) => a.name)).toEqual(['Ada Ng']);
    expect(p.updated).toEqual([]);
  });

  it('only loads columns the table has: names only, to start with', () => {
    const p = plan('Name,Title\nElla,PM\n', [], COLUMNS);
    expect(p.loaded).toEqual(['name']);
    expect(p.ignored).toEqual(['Title']);
    expect(p.added).toEqual([{ id: expect.any(String), name: 'Ella' }]);
  });
});

describe('the SQL and the report', () => {
  it('updates changed columns (and updated_at), inserts new people; quotes safely', () => {
    const p = plan("Name,Title\nElla Martinez,Staff Engineer\nSam O'Neil,PM\n", [row('p_ella000001', 'Ella Martinez')]);
    expect(loadSQL(p)).toBe([
      "UPDATE people SET title = 'Staff Engineer', updated_at = 'NOW' WHERE id = 'p_ella000001';",
      `INSERT INTO people (id, name, title, created_at, updated_at) VALUES ('${p.added[0].id}', 'Sam O''Neil', 'PM', 'NOW', 'NOW');`,
      '',
    ].join('\n'));
  });

  it('describes what would change', () => {
    const p = plan('Name,Title,Shoe size\nElla Martinez,Staff Engineer,9\nSam Lee,PM,10\n,PM,\n', [row('p_ella000001', 'Ella Martinez')]);
    expect(describePlan(p)).toBe([
      '2 people in the sheet: 1 new, 1 updated, 0 unchanged; 1 rows skipped.',
      'Columns loaded: name, title',
      'Ignored columns (no such column in the table): Shoe size',
      '',
      'New:',
      '  Sam Lee',
      '',
      'Updated:',
      '  Ella Martinez (matched by name): title – → Staff Engineer',
      '',
      'Skipped:',
      '  line 4: no name',
    ].join('\n'));
  });
});
