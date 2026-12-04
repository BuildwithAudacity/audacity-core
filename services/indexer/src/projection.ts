// Idempotent projection of decoded contract events into Postgres.

import { createHash } from 'node:crypto';
import type { JsonEvent } from '@audacity/shared/src/phase2/events.ts';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';

/** PostgreSQL text/jsonb cannot contain NUL characters. Soroban events can. */
function clean(value: string): string {
  return value.replace(/\u0000/g, '');
}

function str(value: unknown): string {
  if (value === null || value === undefined) return '';
  return clean(String(value));
}

function jsonSafe(value: unknown): unknown {
  if (typeof value === 'string') return clean(value);
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonSafe(v)]));
  }
  return value;
}

function num(value: unknown): string {
  if (value === null || value === undefined) return '0';
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of ['advance', 'amount', 'principal', 'fx_rate', 'epoch', 'value']) {
      if (obj[key] !== undefined) return num(obj[key]);
    }
    return '0';
  }
  try { return BigInt(value as string | number).toString(); } catch { return '0'; }
}

export async function applyDecodedEvent(db: Queryable, ev: JsonEvent): Promise<void> {
  const payload = JSON.stringify({ topics: jsonSafe(ev.topics), value: jsonSafe(ev.value) });
  const eventKey = clean(ev.id || '') || createHash('sha256').update(payload).digest('hex');
  const inserted = await db.query(
    `INSERT INTO events (ledger, tx_hash, contract, name, event_key, payload_json)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (ledger, tx_hash, contract, name, event_key) DO NOTHING
     RETURNING ledger`,
    [
      ev.ledger, clean(ev.txHash), clean(ev.contract), clean(ev.name),
      eventKey, payload,
    ],
  );
  // Incremental updates (repaid, positions, filled) must not be applied twice
  // when a ledger is replayed or the indexer restarts.
  if (!inserted.rows.length) return;

  const t = ev.topics;
  const v = ev.value as Record<string, unknown> | string | null;
  const obj = v && typeof v === 'object' ? v : {};
  const name = ev.name
    .replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
    .replace(/^([a-z])/, (c) => c.toUpperCase());

  switch (name) {
    case 'PoolCreated': {
      const pool = str(t[1] ?? obj.pool);
      const asset = str(t[2] ?? obj.asset);
      if (!pool || !asset) return;
      await db.query(
        `INSERT INTO pools (address, config_json, asset, originator, created_at)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (address) DO NOTHING`,
        [pool, JSON.stringify(obj), asset, str(obj.originator), ev.ledger],
      );
      return;
    }
    case 'InvoiceRegistered': {
      const id = num(t[1] ?? obj.id);
      const pool = str(t[2] ?? obj.pool ?? ev.contract);
      const shipper = str(obj.shipper_id ?? t[3]);
      await db.query(
        `INSERT INTO invoices
           (id, pool, originator, seller_ref, shipper_id, invoice_number,
            face_value_local, fx_rate, face_value, issue_date, due_date, doc_hash,
            status, advance, repaid, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, $8, $9, $10, 'Registered', 0, 0, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          id, pool, str(obj.originator ?? process.env.ORIGINATOR_ADDRESS ?? ''),
          str(obj.seller_ref ?? 'seller'), shipper,
          str(obj.invoice_number ?? `INV-${id}`), num(obj.face_value_local),
          num(obj.issue_date), num(obj.due_date), str(obj.doc_hash ?? `hash-${id}`), ev.ledger,
        ],
      );
      return;
    }
    case 'InvoiceVerified': {
      const id = num(t[1] ?? obj.id);
      await db.query(
        `UPDATE invoices SET fx_rate = $2, face_value = $3, status = 'Verified', updated_at = $4 WHERE id = $1`,
        [id, num(obj.fx_rate ?? (typeof v === 'string' ? v : 0)), num(obj.face_value ?? 0), ev.ledger],
      );
      return;
    }
    case 'InvoiceStatusChanged': {
      const id = num(t[1] ?? obj.id);
      await db.query(
        `UPDATE invoices SET status = $2, updated_at = $3 WHERE id = $1`,
        [id, str(obj.status ?? t[2] ?? v), ev.ledger],
      );
      return;
    }
    case 'InvoiceFunded': {
      const id = num(t[1] ?? obj.id);
      await db.query(
        `UPDATE invoices SET advance = $2, status = 'Funded', funded_at = $3, updated_at = $3 WHERE id = $1`,
        [id, num(v), ev.ledger],
      );
      return;
    }
    case 'RepaymentPosted': {
      const id = num(t[1] ?? obj.id);
      await db.query(
        `UPDATE invoices SET repaid = repaid + $2, repaid_at = COALESCE(repaid_at, $3), updated_at = $3 WHERE id = $1`,
        [id, (BigInt(num(obj.principal)) + BigInt(num(obj.income))).toString(), ev.ledger],
      );
      return;
    }
    case 'EpochClosed': {
      const pool = ev.contract;
      await db.query(
        `INSERT INTO epochs
           (pool, epoch, day, cash, pool_value, senior_value, junior_value, senior_price, junior_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (pool, epoch) DO NOTHING`,
        [
          pool, num(obj.epoch), ev.ledger, num(obj.cash), num(obj.pool_value),
          num(obj.senior_value), num(obj.junior_value), num(obj.senior_price),
          num(obj.junior_price),
        ],
      );
      return;
    }
    case 'DepositRequested':
    case 'WithdrawRequested': {
      const wallet = str(t[1] ?? obj.wallet);
      await db.query(
        `INSERT INTO requests (id, pool, wallet, tranche, kind, amount, filled, status, day)
         VALUES ($1, $2, $3, $4, $5, $6, 0, 'pending', $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          num(obj.id ?? ev.ledger), ev.contract, wallet, str(obj.tranche),
          name === 'DepositRequested' ? 'deposit' : 'withdraw',
          num(obj.amount ?? obj.shares), ev.ledger,
        ],
      );
      return;
    }
    case 'VaultMint':
    case 'VaultBurn': {
      const vault = ev.contract;
      const wallet = str(t[1] ?? obj.wallet);
      const amount = num(obj.amount ?? v);
      const { rows } = await db.query('SELECT pool, tranche FROM vaults WHERE address = $1', [vault]);
      if (!rows.length || !wallet) return;
      const { pool, tranche } = rows[0] as { pool: string; tranche: string };
      const id = `${ev.txHash}:${vault}:${ev.ledger}:${wallet}:${name}:${amount}`;
      const inserted = await db.query(
        `INSERT INTO vault_events (id, pool, wallet, tranche, kind, amount)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [id, pool, wallet, tranche, name === 'VaultMint' ? 'mint' : 'burn', amount],
      ) as unknown as { rowCount?: number };
      if (!inserted.rowCount) return;
      const delta = name === 'VaultMint' ? BigInt(amount) : -BigInt(amount);
      await db.query(
        `INSERT INTO positions (pool, wallet, tranche, shares) VALUES ($1,$2,$3,$4)
         ON CONFLICT (pool, wallet, tranche)
         DO UPDATE SET shares = positions.shares + EXCLUDED.shares`,
        [pool, wallet, tranche, delta.toString()],
      );
      return;
    }
    default:
      return;
  }
}
