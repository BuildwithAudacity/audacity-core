// Repair for invoices indexed before the registry event carried the full
// record. Reads each invoice from the contract (source of truth) and
// refreshes the indexed columns, including the real invoice number.

import {
  Account, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative,
} from '@stellar/stellar-sdk';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';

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
