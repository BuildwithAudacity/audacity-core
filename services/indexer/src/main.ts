import { backfillInvoices, backfillPositions, backfillVaults } from './backfill.ts';
import { consumedLedger, createDb, ingestRange, rebuild, runForever } from './indexer.ts';

const url = process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity';
const rpcUrl = process.env.STELLAR_RPC_URL ?? 'http://localhost:8000/rpc';
const mode = process.argv[2] ?? 'run';
const db = createDb(url);

if (mode === 'rebuild') {
  await rebuild(db, rpcUrl);
  console.log('rebuild complete');
  await db.end();
} else if (mode === 'once') {
  const count = await ingestRange(db, rpcUrl, (await consumedLedger(db)) + 1);
  console.log(`ingested ${count} events`);
  await db.end();
} else if (mode === 'backfill-positions') {
  const count = await backfillPositions(db);
  console.log(`replayed ${count} vault events`);
  await db.end();
} else if (mode === 'backfill-invoices') {
  const count = await backfillInvoices(
    db,
    rpcUrl,
    process.env.REGISTRY_ADDRESS ?? '',
    process.env.STELLAR_NETWORK_PASSPHRASE ?? '',
    process.env.OPS_ADDRESS ?? '',
  );
  console.log(`refreshed ${count} invoices from the registry contract`);
  await db.end();
} else {
  await backfillVaults(db);
  await runForever(db, rpcUrl);
}
