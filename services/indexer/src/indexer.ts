// RPC event ingestion. Idempotent: an event already in the DB is never applied twice.

import {
  Account, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import pg from 'pg';
import { makeDecoder, type JsonEvent } from '@audacity/shared/src/phase2/events.ts';
import { clearProjections, type Queryable } from '@audacity/shared/src/phase2/db.ts';
import { applyDecodedEvent } from './projection.ts';
import { refreshInvoice, refreshRequest } from './backfill.ts';

const decode = makeDecoder(xdr as any);

/** The deployed pool's request event omits the id, so read it from contract state. */
async function resolveRequestId(
  rpcUrl: string,
  pool: string,
  wallet: string,
  tranche: string,
  amount: string,
  startFrom = 0,
): Promise<string> {
  const source = process.env.OPS_ADDRESS || '';
  if (!source || !wallet || !amount) return '';
  try {
    const server = new rpc.Server(rpcUrl, { allowHttp: true });
    const account = await server.getAccount(source);
    const passphrase = process.env.STELLAR_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015';
    let best = '';
    let bestDay = BigInt(0);
    for (let id = startFrom; id < startFrom + 20; id++) {
      const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
        fee: '100', networkPassphrase: passphrase,
      })
        .addOperation(new Contract(pool).call('get_request', nativeToScVal(BigInt(id), { type: 'u64' })))
        .setTimeout(30)
        .build();
      const simulation = await server.simulateTransaction(tx) as any;
      if (rpc.Api.isSimulationError(simulation)) break;
      const record = scValToNative(simulation.result.retval) as Record<string, unknown>;
      const recTranche = Array.isArray(record.tranche) ? String(record.tranche[0]) : String(record.tranche ?? '');
      const recStatus = Array.isArray(record.status) ? String(record.status[0]) : String(record.status ?? '');
      const day = BigInt(String(record.day ?? 0));
      if (String(record.wallet) === wallet && String(record.amount) === amount
        && recTranche.toLowerCase() === tranche.toLowerCase() && recStatus.toLowerCase() === 'pending'
        && day > bestDay) {
        best = String(id);
        bestDay = day;
      }
    }
    return best;
  } catch {
    return '';
  }
}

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

// The consumed position is deliberately separate from MAX(events.ledger): a
// quiet stretch with no contract events still counts as read, and the chain
// tip must not be reported as "lag" just because nobody emitted an event.
export async function consumedLedger(db: Queryable): Promise<number> {
  await db.query(
    `CREATE TABLE IF NOT EXISTS indexer_state (
       id INTEGER PRIMARY KEY,
       consumed_ledger BIGINT NOT NULL DEFAULT 0,
       updated_at BIGINT NOT NULL DEFAULT 0
     )`,
  );
  await db.query('INSERT INTO indexer_state (id, consumed_ledger) VALUES (1, 0) ON CONFLICT (id) DO NOTHING');
  const { rows } = await db.query('SELECT consumed_ledger FROM indexer_state WHERE id = 1');
  const stored = Number(rows[0]?.consumed_ledger ?? 0);
  if (stored > 0) return stored;
  // Fresh state with an existing index: seed from the last stored event, or the
  // indexer will ask the RPC for ledgers it no longer retains.
  const existing = await lastLedger(db);
  if (existing > 0) {
    await setConsumedLedger(db, existing);
    return existing;
  }
  return 0;
}

export async function setConsumedLedger(db: Queryable, ledger: number): Promise<void> {
  // Cron runs can overlap: each run reads its starting cursor before another
  // run finishes. Never let a slower, older run move the cursor backwards.
  await db.query(
    `UPDATE indexer_state
        SET consumed_ledger = GREATEST(consumed_ledger, $1),
            updated_at = CASE WHEN $1 > consumed_ledger THEN $2 ELSE updated_at END
      WHERE id = 1`,
    [ledger, Date.now()],
  );
}

/** Explicit rewind, used only by a full rebuild after projections are cleared. */
export async function resetConsumedLedger(db: Queryable, ledger: number): Promise<void> {
  // The monotonic guard trigger must not block an intentional full rebuild.
  await db.query('ALTER TABLE indexer_state DISABLE TRIGGER indexer_cursor_monotonic');
  try {
    await db.query('UPDATE indexer_state SET consumed_ledger = $1, updated_at = $2 WHERE id = 1', [ledger, Date.now()]);
  } finally {
    await db.query('ALTER TABLE indexer_state ENABLE TRIGGER indexer_cursor_monotonic');
  }
}

type PageParams = { startLedger?: number; cursor?: string; limit?: number };

/** Primary RPC first, then any configured fallbacks. */
function rpcUrls(primary: string): string[] {
  const extra = (process.env.STELLAR_RPC_FALLBACK_URLS ?? '')
    .split(',').map((u) => u.trim()).filter(Boolean);
  return [primary, ...extra.filter((u) => u !== primary)];
}

const CONTRACT_ID_RE = /^C[A-Z2-7]{55}$/;
const MAX_CONTRACTS_PER_FILTER = 5;
const MAX_EVENT_FILTERS = 5;

/** Only these contracts matter to our projections. Everything else on testnet is noise. */
async function relevantContracts(db: Queryable): Promise<string[]> {
  const configured = [
    process.env.REGISTRY_ADDRESS,
    process.env.FACTORY_ADDRESS,
    process.env.POOL_1_ADDRESS,
    process.env.POOL_2_ADDRESS,
    ...(process.env.ORIGINATOR_POOLS ?? '').split(','),
  ].map((value) => String(value ?? '').trim()).filter(Boolean);
  const { rows: assignments } = await db.query('SELECT pool FROM pool_originators');
  for (const row of assignments) configured.push(String(row.pool).trim());
  const { rows } = await db.query('SELECT address FROM vaults');
  for (const row of rows) configured.push(String(row.address).trim());
  // Soroban RPC rejects non-StrKey contract IDs and limits getEvents to 5 filters * 5 IDs.
  return [...new Set(configured)]
    .filter((id) => CONTRACT_ID_RE.test(id))
    .slice(0, MAX_CONTRACTS_PER_FILTER * MAX_EVENT_FILTERS);
}

export async function ingestPage(
  db: Queryable,
  rpcUrl: string,
  params: PageParams,
): Promise<{ count: number; cursor?: string; latestLedger: number; lastEventLedger: number }> {
  const contractIds = await relevantContracts(db);
  if (!contractIds.length) {
    return { count: 0, cursor: undefined, latestLedger: 0, lastEventLedger: 0 };
  }
  const filters: Array<{ type: 'contract'; contractIds: string[] }> = [];
  for (let i = 0; i < contractIds.length; i += MAX_CONTRACTS_PER_FILTER) {
    filters.push({
      type: 'contract',
      contractIds: contractIds.slice(i, i + MAX_CONTRACTS_PER_FILTER),
    });
  }
  const request = params.cursor
    ? { filters, cursor: params.cursor, limit: params.limit ?? 200 }
    : { filters, startLedger: params.startLedger ?? 1, limit: params.limit ?? 200 };
  // Rotate through RPC providers on failure so one flaky public endpoint
  // cannot stall the indexer. Keep retrying the whole list a few times.
  const urls = rpcUrls(rpcUrl);
  let response: any;
  for (let attempt = 0; ; attempt++) {
    const server = new rpc.Server(urls[attempt % urls.length], { allowHttp: true });
    try {
      response = await server.getEvents(request as any);
      break;
    } catch (error) {
      const text = String((error as any)?.message ?? error);
      const range = text.match(/ledger range:\s*(\d+)\s*-\s*(\d+)/);
      if (range && params.startLedger !== undefined && params.startLedger < Number(range[1])) {
        // The RPC keeps only a recent window. Jump to its earliest retained
        // ledger instead of retrying an impossible request forever.
        await setConsumedLedger(db, Number(range[1]) - 1);
        return { count: 0, cursor: undefined, latestLedger: Number(range[2]), lastEventLedger: 0 };
      }
      if (attempt >= urls.length * 5 - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** (attempt % 5)));
    }
  }
  const events = (response as any).events ?? [];
  for (const raw of events) {
    const decoded: JsonEvent = decode({
      id: raw.id ? String(raw.id) : undefined,
      contractId: raw.contractId,
      topic: raw.topic ?? raw.topics ?? [],
      value: raw.value,
      ledger: Number(raw.ledger ?? params.startLedger ?? 0),
      txHash: raw.txHash ?? '',
    });
    await applyDecodedEvent(db, decoded);

    // Request events omit the contract's sequential id. Replace the temporary
    // ledger-based id with the real one so Cancel request works in the UI.
    const requestEvent = decoded.name.toLowerCase();
    if (requestEvent === 'depositrequested' || requestEvent === 'deposit_requested'
      || requestEvent === 'withdrawrequested' || requestEvent === 'withdraw_requested') {
      const value = decoded.value as Record<string, unknown> | null;
      const wallet = String(decoded.topics?.[1] ?? value?.wallet ?? '');
      const amount = String(value?.amount ?? value?.shares ?? '');
      const trancheValue = value?.tranche;
      const tranche = Array.isArray(trancheValue) ? String(trancheValue[0]) : String(trancheValue ?? 'Senior');
      const { rows: maxRows } = await db.query(
        `SELECT COALESCE(MAX(CAST(id AS BIGINT)), 0)::text AS max_id
           FROM requests WHERE pool = $1 AND id::text ~ '^[0-9]+$' AND CAST(id AS BIGINT) < 1000000`,
        [String(decoded.contract)],
      );
      const startFrom = Number(maxRows[0]?.max_id ?? 0);
      const realId = await resolveRequestId(
        rpcUrl, String(decoded.contract), wallet, tranche, amount, startFrom,
      );
      if (realId && realId !== String(decoded.ledger)) {
        await db.query(
          'UPDATE requests SET id = $1 WHERE id = $2 AND pool = $3',
          [realId, String(decoded.ledger), String(decoded.contract)],
        );
      }
    }

    // The deployed testnet registry's event carries only id/pool/shipper. Fill
    // the rest from contract state so indexed reads show the real invoice data.
    // The deployed registry's events omit invoice_number, face_value and other
    // fields. Hydrate from contract state for every invoice-related event so
    // verified invoices get a real USDT face value, not 0.
    const invoiceEvents = new Set([
      'InvoiceRegistered', 'invoice_registered',
      'InvoiceVerified', 'invoice_verified',
      'InvoiceFunded', 'invoice_funded',
      'RepaymentPosted', 'repayment_posted',
      'InvoiceStatusChanged', 'invoice_status_changed',
    ]);
    if (invoiceEvents.has(decoded.name) && process.env.REGISTRY_ADDRESS
        && decoded.contract === process.env.REGISTRY_ADDRESS) {
      const payload = decoded.value as Record<string, unknown> | null;
      const id = decoded.topics[1] ?? payload?.id;
      if (id !== undefined) {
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

    // epoch_closed does not list request IDs. Refresh each pending request
    // for this pool from the contract so the UI shows settled/partial status.
    const epochClosed = decoded.name === 'EpochClosed' || decoded.name === 'epoch_closed';
    if (epochClosed) {
      const { rows } = await db.query(
        "SELECT id::text AS id FROM requests WHERE pool = $1 AND status IN ('pending', 'partial')",
        [decoded.contract],
      );
      for (const row of rows) {
        try {
          await refreshRequest(
            db, rpcUrl, decoded.contract,
            process.env.STELLAR_NETWORK_PASSPHRASE ?? '',
            process.env.OPS_ADDRESS ?? '', String(row.id),
          );
        } catch (error) {
          console.error(`request hydration failed for ${row.id}`, error);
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
  limit = 1000,
  maxPages = 100,
): Promise<number> {
  let cursor: string | undefined;
  let pages = 0;
  let total = 0;
  let consumed = startLedger - 1;

  for (;;) {
    const page = await ingestPage(db, rpcUrl, cursor ? { cursor, limit } : { startLedger, limit });
    total += page.count;
    pages++;

    if (page.count === 0) {
      // No events after the start ledger: the RPC confirmed we reached the tip.
      await setConsumedLedger(db, page.latestLedger);
      break;
    }
    if (page.lastEventLedger > consumed) consumed = page.lastEventLedger;
    await setConsumedLedger(db, consumed);
    if (page.lastEventLedger >= page.latestLedger || pages > maxPages) {
      await setConsumedLedger(db, page.latestLedger);
      break;
    }
    cursor = page.cursor;
    if (!cursor) break;
  }
  return total;
}

/** Ingest only the ledger that contains a just-submitted transaction. */
export async function ingestLedger(db: Queryable, rpcUrl: string, ledger: number): Promise<number> {
  const page = await ingestPage(db, rpcUrl, { startLedger: ledger, limit: 1000 });
  // Intentionally do NOT advance consumed_ledger here: on-demand ingest may be
  // ahead of the sequential Cron cursor, so advancing it would skip intermediate
  // ledgers [consumed_ledger + 1 .. ledger - 1]. Cron advances sequentially and
  // idempotently skips already-inserted events.
  return page.count;
}

export async function rebuild(db: Queryable, rpcUrl: string): Promise<void> {
  await clearProjections(db);
  await resetConsumedLedger(db, 0);
  let cursor: string | undefined;
  let pages = 0;
  const startLedger = Number(process.env.INDEXER_START_LEDGER ?? 1);
  for (;;) {
    const page = await ingestPage(db, rpcUrl, cursor ? { cursor, limit: 1000 } : { startLedger, limit: 1000 });
    pages++;
    if (page.count === 0) {
      await setConsumedLedger(db, page.latestLedger);
      break;
    }
    if (page.lastEventLedger > 0) await setConsumedLedger(db, page.lastEventLedger);
    if (page.lastEventLedger >= page.latestLedger || pages > 10000) {
      await setConsumedLedger(db, page.latestLedger);
      break;
    }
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
      await ingestRange(db, rpcUrl, (await consumedLedger(db)) + 1);
    } catch (error) {
      console.error('indexer poll failed', error);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
