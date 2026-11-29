// Repair for invoices indexed before the registry event carried the full
// record. Reads each invoice from the contract (source of truth) and
// refreshes the indexed columns, including the real invoice number.

import {
  Account, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative,
} from '@stellar/stellar-sdk';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';
import type { JsonEvent } from '@audacity/shared/src/phase2/events.ts';
import { applyDecodedEvent } from './projection.ts';

function val(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'bigint' || typeof value === 'number') return value.toString();
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (!Object.keys(obj).length) return '';
    if (Buffer.isBuffer(value)) return Buffer.from(value as Uint8Array).toString('hex');
  }
  return String(value);
}

function number(value: unknown): string {
  try { return BigInt(value as string | number | bigint).toString(); } catch { return '0'; }
}

function hash(value: unknown): string {
  if (typeof value === 'string') return value.replace(/^0x/, '');
  if (value && typeof value === 'object' && 'length' in value) {
    return Buffer.from(value as Uint8Array).toString('hex');
  }
  return '';
}

/** Read one invoice from the registry and refresh its indexed columns. */
export async function refreshInvoice(
  db: Queryable,
  rpcUrl: string,
  registry: string,
  passphrase: string,
  source: string,
  id: string | number,
): Promise<void> {
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const contract = new Contract(registry);
  const account = await server.getAccount(source);
  const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
    fee: '100',
    networkPassphrase: passphrase,
  })
    .addOperation(contract.call('get_invoice', nativeToScVal(BigInt(String(id)), { type: 'u64' })))
    .setTimeout(60)
    .build();
  const simulation = await server.simulateTransaction(tx) as any;
  if (rpc.Api.isSimulationError(simulation)) {
    throw new Error(`get_invoice ${id}: ${simulation.error}`);
  }
  const record = scValToNative(simulation.result.retval) as Record<string, unknown>;
  await db.query(
    `UPDATE invoices SET
       pool = $2, originator = $3, seller_ref = $4, shipper_id = $5, invoice_number = $6,
       face_value_local = $7, fx_rate = $8, face_value = $9, issue_date = $10,
       due_date = $11, doc_hash = $12, status = $13, updated_at = updated_at
     WHERE id = $1`,
    [
      id, val(record.pool), val(record.originator), val(record.seller_ref),
      val(record.shipper_id), val(record.invoice_number), number(record.face_value_local),
      number(record.fx_rate), number(record.face_value), number(record.issue_date),
      number(record.due_date), hash(record.doc_hash), val(record.status),
    ],
  );
}

/** Refresh one investor request from the pool contract. */
export async function refreshRequest(
  db: Queryable,
  rpcUrl: string,
  pool: string,
  passphrase: string,
  source: string,
  id: string,
): Promise<void> {
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const account = await server.getAccount(source);
  const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
    fee: '100', networkPassphrase: passphrase,
  })
    .addOperation(new Contract(pool).call('get_request', nativeToScVal(BigInt(id), { type: 'u64' })))
    .setTimeout(60)
    .build();
  const simulation = await server.simulateTransaction(tx) as any;
  if (rpc.Api.isSimulationError(simulation)) throw new Error(`get_request ${id}: ${simulation.error}`);
  const record = scValToNative(simulation.result.retval) as Record<string, unknown>;
  await db.query(
    'UPDATE requests SET filled = $2, status = $3 WHERE id = $1',
    [id, number(record.filled ?? 0), val(record.status ?? 'pending').toLowerCase()],
  );
}

/** Map vault contracts to their pool and tranche using shared transactions. */
export async function backfillVaults(db: Queryable): Promise<number> {
  const { rows } = await db.query(
    `SELECT DISTINCT v.contract AS vault, p.contract AS pool
     FROM events v
     JOIN events p ON p.ledger = v.ledger AND p.tx_hash = v.tx_hash
     WHERE v.name IN ('vault_mint', 'vault_burn') AND p.name = 'epoch_closed'`,
  );
  let count = 0;
  for (const row of rows) {
    const rpcUrl = process.env.STELLAR_RPC_URL ?? '';
    const passphrase = process.env.STELLAR_NETWORK_PASSPHRASE ?? '';
    const source = process.env.OPS_ADDRESS ?? '';
    const server = new rpc.Server(rpcUrl, { allowHttp: true });
    try {
      const account = await server.getAccount(source);
      const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
        fee: '100', networkPassphrase: passphrase,
      })
        .addOperation(new Contract(String(row.vault)).call('name'))
        .setTimeout(60)
        .build();
      const simulation = await server.simulateTransaction(tx) as any;
      if (rpc.Api.isSimulationError(simulation)) continue;
      const name = String(scValToNative(simulation.result.retval) ?? '');
      const tranche = name.includes('Senior') ? 'Senior' : 'Junior';
      await db.query(
        'INSERT INTO vaults (address, pool, tranche) VALUES ($1,$2,$3) ON CONFLICT (address) DO UPDATE SET pool=$2, tranche=$3',
        [String(row.vault), String(row.pool), tranche],
      );
      count++;
    } catch { /* a vault may not be reachable; skip it */ }
  }
  return count;
}

/** Replay stored vault events into positions after the vault map is known. */
export async function backfillPositions(db: Queryable): Promise<number> {
  await backfillVaults(db);
  const { rows } = await db.query(
    `SELECT ledger, tx_hash, contract, name, payload_json
     FROM events WHERE name IN ('vault_mint','vault_burn') ORDER BY ledger`,
  );
  for (const row of rows) {
    const payload = row.payload_json as { topics: unknown[]; value: unknown } | null;
    const event: JsonEvent = {
      contract: String(row.contract),
      name: String(row.name),
      topics: payload?.topics ?? [],
      value: payload?.value ?? null,
      ledger: Number(row.ledger),
      txHash: String(row.tx_hash ?? ''),
    };
    await applyDecodedEvent(db, event);
  }
  return rows.length;
}

export async function backfillInvoices(
  db: Queryable,
  rpcUrl: string,
  registry: string,
  passphrase: string,
  source: string,
): Promise<number> {
  const { rows } = await db.query('SELECT id FROM invoices ORDER BY id');
  for (const row of rows) {
    await refreshInvoice(db, rpcUrl, registry, passphrase, source, String(row.id));
  }
  return rows.length;
}
