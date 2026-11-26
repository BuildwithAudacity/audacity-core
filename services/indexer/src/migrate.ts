import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from './indexer.ts';

const sqlPath = fileURLToPath(new URL('../../../infra/db/001_init.sql', import.meta.url));
const connectionString = process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity';
const db = createDb(connectionString);
await db.query(readFileSync(sqlPath, 'utf8'));
console.log('migration applied');
await db.end();
