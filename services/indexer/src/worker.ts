// Cron Worker: ingest one batch of Soroban events into Postgres.
// Also exposes a secret-protected /ingest endpoint so the API can trigger a
// catch-up immediately after a transaction is submitted.
import { consumedLedger, createDb, ingestLedger, ingestRange } from './indexer.ts';

interface Env {
  HYPERDRIVE: { connectionString: string };
  STELLAR_RPC_URL?: string;
  STELLAR_NETWORK_PASSPHRASE?: string;
  OPS_ADDRESS?: string;
  REGISTRY_ADDRESS?: string;
  FACTORY_ADDRESS?: string;
  POOL_1_ADDRESS?: string;
  POOL_2_ADDRESS?: string;
  INGEST_SECRET?: string;
}

function applyEnv(env: Env): void {
  if (env.OPS_ADDRESS) process.env.OPS_ADDRESS = env.OPS_ADDRESS;
  if (env.REGISTRY_ADDRESS) process.env.REGISTRY_ADDRESS = env.REGISTRY_ADDRESS;
  if (env.FACTORY_ADDRESS) process.env.FACTORY_ADDRESS = env.FACTORY_ADDRESS;
  if (env.POOL_1_ADDRESS) process.env.POOL_1_ADDRESS = env.POOL_1_ADDRESS;
  if (env.POOL_2_ADDRESS) process.env.POOL_2_ADDRESS = env.POOL_2_ADDRESS;
  if (env.STELLAR_NETWORK_PASSPHRASE) {
    process.env.STELLAR_NETWORK_PASSPHRASE = env.STELLAR_NETWORK_PASSPHRASE;
  }
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
    try {
      return JSON.stringify(error);
    } catch {
      /* fall through */
    }
  }
  return String(error);
}

function unauthorized(): Response {
  return Response.json({ error: 'unauthorized' }, { status: 401 });
}

export default {
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    applyEnv(env);
    const db = createDb(env.HYPERDRIVE.connectionString);
    try {
      const rpcUrl = env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
      const count = await ingestRange(db, rpcUrl, (await consumedLedger(db)) + 1);
      console.log(`indexed ${count} events`);
    } finally {
      await db.end().catch(() => {});
    }
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    applyEnv(env);
    const url = new URL(request.url);
    if (url.pathname !== '/ingest') {
      return Response.json({ service: 'audacity-indexer', status: 'ok' });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'method not allowed' }, { status: 405 });
    }
    if (!env.INGEST_SECRET || request.headers.get('x-ingest-secret') !== env.INGEST_SECRET) {
      return unauthorized();
    }

    let ledger = 0;
    try {
      const body = await request.json() as { ledger?: number | string };
      ledger = Number(body.ledger ?? 0) || 0;
    } catch { /* empty body means catch up from the cursor */ }

    const db = createDb(env.HYPERDRIVE.connectionString);
    try {
      const rpcUrl = env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
      let count: number;
      let from: number;
      if (ledger > 0) {
        count = await ingestLedger(db, rpcUrl, ledger);
        from = ledger;
      } else {
        from = (await consumedLedger(db)) + 1;
        // Bounded catch-up for callers that do not know the transaction ledger.
        count = await ingestRange(db, rpcUrl, from, 1000, 20);
      }
      const to = await consumedLedger(db);
      return Response.json({ ok: true, from, to, count });
    } catch (error) {
      return Response.json({ ok: false, error: formatError(error) }, { status: 500 });
    } finally {
      await db.end().catch(() => {});
    }
  },
};
