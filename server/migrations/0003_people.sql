-- People mentioned in the journal (docs/thinking/people.md). Starts with
-- names only; later migrations add columns (nickname, title, team, …), and
-- `npm --prefix server run people` fills them in from a spreadsheet.
CREATE TABLE people (
  id TEXT PRIMARY KEY,           -- 'p_x7k2q9…': random, made by whoever creates the person
  name TEXT NOT NULL,            -- 'Ella Martinez'
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  merged_into TEXT               -- set when two rows turn out to be one person
);
CREATE INDEX people_name ON people (lower(name));
