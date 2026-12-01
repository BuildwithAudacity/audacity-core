import pg from 'pg';
import { findActions, type AlertSink } from './keeper.ts';

const apiUrl = process.env.API_URL ?? 'http://localhost:3001';
const keeperKey = process.env.KEEPER_ADDRESS ?? '';
const consoleSink: AlertSink = { alert: (message) => console.warn('[keeper alert]', message) };

async function tick(db: { query(text: string): Promise<{ rows: Record<string, unknown>[] }> }, sink: AlertSink): Promise<number> {
  const { rows } = await db.query(
    `SELECT i.id::text, i.pool, i.status, i.due_date::text, i.advance::text
       FROM invoices i WHERE i.status IN ('Funded', 'Late')`,
  );
  const actions = findActions(rows as any, { lateAfterDays: 30, defaultAfterDays: 90 }, Math.floor(Date.now() / 1000));
  for (const action of actions) {
    const response = await fetch(`${apiUrl}/tx/build`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        source: keeperKey,
        contract: action.pool,
        method: action.method,
        args: [{ type: 'u64', value: action.invoiceId }],
      }),
    });
    if (!response.ok) {
      sink.alert(`failed to build ${action.method} for invoice ${action.invoiceId}: ${response.status}`);
    }
  }
  const pools = Array.from(new Set(rows.map((r: any) => r.pool as string)));
  for (const pool of pools) {
    const response = await fetch(`${apiUrl}/tx/build`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: keeperKey, contract: pool, method: 'extend_ttls', args: [] }),
    });
    if (!response.ok) sink.alert(`failed to build TTL extension for pool ${pool}: ${response.status}`);
  }
  sink.alert(`TTL extension requested for ${pools.length} pools (${rows.length} active invoices)`);
  return actions.length;
}

if (process.argv[1]?.endsWith('main.ts')) {
  const db = new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity',
  });
  const interval = Number(process.env.KEEPER_INTERVAL_MS ?? 60_000);
  for (;;) {
    try { await tick(db, consoleSink); } catch (error) { console.error('keeper tick failed', error); }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

export { tick };
