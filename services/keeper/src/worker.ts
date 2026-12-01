// Cron Worker: build late/default and TTL-extension transactions for the keeper.
import { createDb } from './db.ts';
import { findActions, type AlertSink } from './keeper.ts';

interface Env {
  HYPERDRIVE: { connectionString: string };
  API_URL?: string;
  KEEPER_ADDRESS?: string;
}

const sink: AlertSink = { alert: (message) => console.warn('[keeper]', message) };

async function tick(env: Env): Promise<void> {
  const db = createDb(env.HYPERDRIVE.connectionString);
  const apiUrl = env.API_URL || 'https://audacity-api.trucki.workers.dev';
  const keeperKey = env.KEEPER_ADDRESS || '';
  try {
    const { rows } = await db.query(
      `SELECT i.id::text, i.pool, i.status, i.due_date::text, i.advance::text
         FROM invoices i WHERE i.status IN ('Funded', 'Late')`,
    );
    const actions = findActions(rows as any, { lateAfterDays: 30, defaultAfterDays: 90 }, Math.floor(Date.now() / 1000));
    for (const action of actions) {
      const response = await fetch(`${apiUrl}/tx/build`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: keeperKey, contract: action.pool, method: action.method, args: [{ type: 'u64', value: action.invoiceId }] }),
      });
      if (!response.ok) sink.alert(`failed to build ${action.method} for invoice ${action.invoiceId}: ${response.status}`);
    }
    for (const pool of Array.from(new Set(rows.map((r: any) => r.pool as string)))) {
      const response = await fetch(`${apiUrl}/tx/build`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: keeperKey, contract: pool, method: 'extend_ttls', args: [] }),
      });
      if (!response.ok) sink.alert(`failed to build TTL extension for pool ${pool}: ${response.status}`);
    }
    sink.alert(`keeper tick: ${actions.length} status actions`);
  } finally {
    await db.end().catch(() => {});
  }
}

export default {
  async scheduled(_controller: unknown, env: Env): Promise<void> { await tick(env); },
  async fetch(): Promise<Response> { return Response.json({ service: 'audacity-keeper', status: 'ok' }); },
};
