-- People's titles, shown under their names (the @ list, ⌘K, their page).
-- Filled from a spreadsheet: npm --prefix server run people (docs/people.md).
ALTER TABLE people ADD COLUMN title TEXT;
