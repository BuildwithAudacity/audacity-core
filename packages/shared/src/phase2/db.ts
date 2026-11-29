// Minimal Postgres helper for the indexer/API/keeper. Uses the `pg` package
// provided by the consuming service so this module stays dependency-light.

export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export async function applyMigrations(
  db: Queryable,
  statements: string,
): Promise<void> {
  await db.query(statements);
}

export async function clearProjections(db: Queryable): Promise<void> {
  await db.query('TRUNCATE events, epochs, positions, requests, whitelist_entries, invoices, pools, vaults, vault_events RESTART IDENTITY CASCADE');
}

export function bigintToString(value: unknown): string {
  if (value === null || value === undefined) return '0';
  return BigInt(value as string | number | bigint).toString();
}
