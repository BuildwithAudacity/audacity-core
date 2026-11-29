import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from './indexer.ts';

const dir = fileURLToPath(new URL('../../../infra/db/', import.meta.url));
const connectionString = process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity';
const db = createDb(connectionString);

for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  await db.query(readFileSync(`${dir}${file}`, 'utf8'));
  console.log(`applied ${file}`);
}
await db.end();
