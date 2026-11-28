// RPC event ingestion. Idempotent: an event already in the DB is never applied twice.

import { rpc, xdr } from '@stellar/stellar-sdk';
import pg from 'pg';
import { makeDecoder, type JsonEvent } from '@audacity/shared/src/phase2/events.ts';
import { clearProjections, type Queryable } from '@audacity/shared/src/phase2/db.ts';
import { applyDecodedEvent } from './projection.ts';
import { refreshInvoice } from './backfill.ts';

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

type PageParams = { startLedger?: number; cursor?: string; limit?: number };

export async function ingestPage(
  db: Queryable,
  rpcUrl: string,
  params: PageParams,
): Promise<{ count: number; cursor?: string; latestLedger: number; lastEventLedger: number }> {
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const request = params.cursor
    ? { filters: [], cursor: params.cursor, limit: params.limit ?? 200 }
    : { filters: [], startLedger: params.startLedger ?? 1, limit: params.limit ?? 200 };
  // The public testnet RPC occasionally drops connections. Retry transient
  // failures so a brief outage cannot stop the indexer for hours.
  let response: any;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await server.getEvents(request as any);
      break;
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  const events = (response as any).events ?? [];
  for (const raw of events) {
    const decoded: JsonEvent = decode({
      contractId: raw.contractId,
      topic: raw.topic ?? raw.topics ?? [],
      value: raw.value,
      ledger: Number(raw.ledger ?? params.startLedger ?? 0),
      txHash: raw.txHash ?? '',
    });
    await applyDecodedEvent(db, decoded);

    // The deployed testnet registry's event carries only id/pool/shipper. Fill
    // the rest from contract state so indexed reads show the real invoice data.
    const registered = decoded.name === 'InvoiceRegistered' || decoded.name === 'invoice_registered';
    if (registered && process.env.REGISTRY_ADDRESS
        && decoded.contract === process.env.REGISTRY_ADDRESS) {
      const payload = decoded.value as Record<string, unknown> | null;
      if (!payload?.invoice_number) {
        const id = decoded.topics[1] ?? payload?.id;
        try {
          await refreshInvoice(
            db, rpcUrl, process.env.REGISTRY_ADDRESS,
            process.env.STELLAR_NETWORK_PASSPHRASE ?? '',
            process.env.OPS_ADDRESS ?? '', String(id),
          );
        } catch (error) {
          console.error(`invoice hydration failed for ${id}`, error);
        }
      }
    }
  }
  return {
    count: events.length,
    cursor: (response as any).cursor,
    latestLedger: Number((response as any).latestLedger ?? 0),
    lastEventLedger: events.length ? Math.max(...events.map((e: any) => Number(e.ledger ?? 0))) : 0,
  };
}

export async function ingestRange(
  db: Queryable,
  rpcUrl: string,
  startLedger: number,
  limit = 200,
): Promise<number> {
  const page = await ingestPage(db, rpcUrl, { startLedger, limit });
  return page.count;
}

export async function rebuild(db: Queryable, rpcUrl: string): Promise<void> {
  await clearProjections(db);
  let cursor: string | undefined;
  let pages = 0;
  const startLedger = Number(process.env.INDEXER_START_LEDGER ?? 1);
  for (;;) {
    const page = await ingestPage(db, rpcUrl, cursor ? { cursor, limit: 200 } : { startLedger, limit: 200 });
    pages++;
    if (page.count === 0 || (page.lastEventLedger > 0 && page.lastEventLedger >= page.latestLedger) || pages > 10000) break;
    cursor = page.cursor;
    if (!cursor) break;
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
