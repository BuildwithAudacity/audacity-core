import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/indexer.ts';
import { applyDecodedEvent } from '../src/projection.ts';
import { clearProjections } from '@audacity/shared/src/phase2/db.ts';
import type { JsonEvent } from '@audacity/shared/src/phase2/events.ts';

const db = createDb(
  process.env.TEST_DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity_test',
);

const POOL = 'CPOOL';
const ASSET = 'CASSET';
const VAULT = 'CVAULT';

const events: JsonEvent[] = [
  {
    contract: 'CFACTORY', name: 'PoolCreated', ledger: 10, txHash: 'tx1',
    topics: ['PoolCreated', POOL, ASSET, 'freight-pool-i'],
    value: { originator: 'SPV-AudaCity', id: 'freight-pool-i' },
  },
  {
    contract: 'CREGISTRY', name: 'InvoiceRegistered', ledger: 11, txHash: 'tx2',
    topics: ['InvoiceRegistered', '1', POOL, 'SHIP-A'],
    value: {
      originator: 'SPV-AudaCity', seller_ref: 'Trucki', invoice_number: 'TRK-001',
      face_value_local: '150000000', issue_date: '1700000000',
      due_date: '1702592000', doc_hash: 'hash-1',
    },
  },
  {
    contract: 'CREGISTRY', name: 'InvoiceVerified', ledger: 12, txHash: 'tx3',
    topics: ['InvoiceVerified', '1'],
    value: { fx_rate: '1500', face_value: '1000000000000' },
  },
  {
    contract: 'CREGISTRY', name: 'InvoiceFunded', ledger: 13, txHash: 'tx4',
    topics: ['InvoiceFunded', '1'], value: '85000000000',
  },
  {
    contract: 'CREGISTRY', name: 'repayment_posted', ledger: 14, txHash: 'tx4a',
    topics: ['repayment_posted', '1'],
    value: { principal: '30000000000', income: '0' },
  },
  {
    contract: POOL, name: 'EpochClosed', ledger: 14, txHash: 'tx5',
    topics: ['EpochClosed'],
    value: {
      epoch: '1', cash: '915000000000', pool_value: '1000000000000',
      senior_value: '800000000000', junior_value: '200000000000',
      senior_price: '10000000', junior_price: '10000000',
    },
  },
  {
    contract: POOL, name: 'deposit_requested', ledger: 15, txHash: 'tx6',
    topics: ['deposit_requested', 'GINVESTOR'],
    value: { amount: '10000000000', tranche: ['Senior'] },
  },
  {
    contract: VAULT, name: 'vault_mint', ledger: 16, txHash: 'tx7',
    topics: ['vault_mint', 'GINVESTOR'],
    value: { amount: '5000000000' },
  },
];

async function seedVault() {
  await db.query(
    'INSERT INTO vaults (address, pool, tranche) VALUES ($1,$2,$3) ON CONFLICT (address) DO UPDATE SET pool=$2, tranche=$3',
    [VAULT, POOL, 'Senior'],
  );
}

async function counts(): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const table of ['pools', 'invoices', 'epochs', 'requests', 'positions', 'vault_events', 'events']) {
    const { rows } = await db.query(`SELECT COUNT(*)::int AS n FROM ${table}`);
    result[table] = Number(rows[0].n);
  }
  return result;
}

test('projection is idempotent and rebuildable', async () => {
  await clearProjections(db);
  await seedVault();
  for (const ev of events) await applyDecodedEvent(db, ev);
  const first = await counts();
  assert.deepEqual(first, {
    pools: 1, invoices: 1, epochs: 1, requests: 1,
    positions: 1, vault_events: 1, events: 8,
  });

  const { rows: inv } = await db.query(
    `SELECT status, fx_rate, face_value, advance, repaid, invoice_number, seller_ref, originator, doc_hash
     FROM invoices WHERE id = 1`,
  );
  assert.equal(inv[0].status, 'Funded');
  assert.equal(String(inv[0].fx_rate), '1500');
  assert.equal(String(inv[0].face_value), '1000000000000');
  assert.equal(String(inv[0].advance), '85000000000');
  assert.equal(String(inv[0].repaid), '30000000000');
  assert.equal(inv[0].invoice_number, 'TRK-001');
  assert.equal(inv[0].seller_ref, 'Trucki');
  assert.equal(inv[0].originator, 'SPV-AudaCity');
  assert.equal(inv[0].doc_hash, 'hash-1');

  const { rows: req } = await db.query('SELECT kind, tranche, amount FROM requests');
  assert.equal(req[0].kind, 'deposit');
  assert.equal(req[0].tranche, 'Senior');
  assert.equal(String(req[0].amount), '10000000000');

  const { rows: pos } = await db.query('SELECT tranche, shares::text AS shares FROM positions');
  assert.equal(pos.length, 1);
  assert.equal(pos[0].tranche, 'Senior');
  assert.equal(String(pos[0].shares), '5000000000');

  for (const ev of events) await applyDecodedEvent(db, ev);
  assert.deepEqual(await counts(), first, 'replaying the same events must not duplicate rows');
  const { rows: replayed } = await db.query('SELECT repaid FROM invoices WHERE id = 1');
  assert.equal(String(replayed[0].repaid), '30000000000', 'replaying a repayment must not add it again');

  await clearProjections(db);
  await seedVault();
  assert.deepEqual(await counts(), {
    pools: 0, invoices: 0, epochs: 0, requests: 0,
    positions: 0, vault_events: 0, events: 0,
  });
  for (const ev of events) await applyDecodedEvent(db, ev);
  assert.deepEqual(await counts(), first, 'rebuild produces the same projection');
  const { rows: rebuilt } = await db.query('SELECT repaid FROM invoices WHERE id = 1');
  assert.equal(String(rebuilt[0].repaid), '30000000000', 'rebuild produces the same repayment total');
  await db.end();
});
