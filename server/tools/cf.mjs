// Run any wrangler command against your own Worker and database (your
// settings in journal.config.json), e.g.
//
//   npm --prefix server run cf -- d1 time-travel info DB
//   npm --prefix server run cf -- tail
//
// ("DB" is the database's binding, so you don't need its name.)
import { wrangler } from './config.mjs';

try {
  process.exit(wrangler(process.argv.slice(2)).status ?? 1);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
