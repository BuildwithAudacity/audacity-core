// RPC event ingestion. Idempotent: an event already in the DB is never applied twice.

import { rpc, xdr } from '@stellar/stellar-sdk';
import pg from 'pg';
import { makeDecoder, type JsonEvent } from '@audacity/shared/src/phase2/events.ts';
import { clearProjections, type Queryable } from '@audacity/shared/src/phase2/db.ts';
import { applyDecodedEvent } from './projection.ts';

const decode = makeDecoder(xdr as any);

export function createDb(connectionString: string): Queryable & { end(): Promise<void> } {
  const pool = new pg.Pool({ connectionString });
  return {
    query: async (text, params) => (await pool.query(text, params)) as any,
    end: () => pool.end(),
  };
}

export async function lastLedger(db: Queryable): Promise<number> {
  const { rows } = await db.query('SELECT COALESCE(MAX(ledger), 0) AS ledger FROM events');
  return Number(rows[0]?.ledger ?? 0);
}

export async function ingestRange(
  db: Queryable,
  rpcUrl: string,
  startLedger: number,
  limit = 200,
): Promise<number> {
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const response = await server.getEvents({ startLedger, limit, filters: [] });
  const events = (response as any).events ?? [];
  for (const raw of events) {
    const decoded: JsonEvent = decode({
      contractId: raw.contractId,
      topics: raw.topics ?? [],
      value: raw.value,
      ledger: Number(raw.ledger ?? startLedger),
      txHash: raw.txHash ?? '',
    });
    await applyDecodedEvent(db, decoded);
  }
  return events.length;
}

export async function rebuild(db: Queryable, rpcUrl: string): Promise<void> {
  await clearProjections(db);
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const latest = await server.getLatestLedger();
  let cursor = 1;
  const end = Number((latest as any).sequence ?? (latest as any).latestLedger ?? 1);
  while (cursor <= end) {
    await ingestRange(db, rpcUrl, cursor, 200);
    cursor += 200;
  }
}

export async function runForever(
  db: Queryable,
  rpcUrl: string,
  intervalMs = 5000,
): Promise<never> {
  for (;;) {
    try {
      await ingestRange(db, rpcUrl, (await lastLedger(db)) + 1);
    } catch (error) {
      console.error('indexer poll failed', error);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
