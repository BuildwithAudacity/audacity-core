// Cron Worker: ingest one batch of Soroban events into Postgres.
import { consumedLedger, createDb, ingestRange } from './indexer.ts';

interface Env {
  HYPERDRIVE: { connectionString: string };
  STELLAR_RPC_URL?: string;
}

export default {
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    const db = createDb(env.HYPERDRIVE.connectionString);
    try {
      const rpcUrl = env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
      const count = await ingestRange(db, rpcUrl, (await consumedLedger(db)) + 1);
      console.log(`indexed ${count} events`);
    } finally {
      await db.end().catch(() => {});
    }
  },
  async fetch(): Promise<Response> {
    return Response.json({ service: 'audacity-indexer', status: 'ok' });
  },
};
