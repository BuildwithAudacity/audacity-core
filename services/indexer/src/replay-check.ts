// Compares indexed epoch snapshots for a deployed pool with the model fixture.
// Run after a dry run: pnpm --filter @audacity/indexer replay:check -- <pool-address>

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from './indexer.ts';

const pool = process.argv[2];
if (!pool) {
  console.error('usage: replay:check -- <pool-address>');
  process.exit(2);
}

const root = fileURLToPath(new URL('../../../', import.meta.url));
const expected = JSON.parse(readFileSync(`${root}demo/differential/expected.json`, 'utf8'));
const db = createDb(process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity');
const { rows } = await db.query(
  'SELECT epoch, pool_value, cash, senior_value, junior_value, senior_price, junior_price FROM epochs WHERE pool = $1 ORDER BY epoch',
  [pool],
);

if (!rows.length) {
  console.log('No indexed epochs for this pool — run the dry run and indexer first.');
  await db.end();
  process.exit(0);
}

const fields: Record<string, string> = {
  pool_value: 'poolValue', cash: 'cash', senior_value: 'seniorValue',
  junior_value: 'juniorValue', senior_price: 'seniorPrice', junior_price: 'juniorPrice',
};
let failures = 0;
for (let i = 0; i < Math.min(rows.length, expected.snapshots.length); i++) {
  const actual = rows[i];
  const exp = expected.snapshots[i];
  for (const [dbField, fixtureField] of Object.entries(fields)) {
    if (String(actual[dbField]) !== String(exp[fixtureField])) {
      console.error(`epoch ${i + 1} ${dbField}: indexed=${actual[dbField]} expected=${exp[fixtureField]}`);
      failures++;
    }
  }
}
await db.end();
if (failures) {
  console.error(`${failures} mismatches`);
  process.exit(1);
}
console.log(`${rows.length} indexed epochs match the reference model`);
