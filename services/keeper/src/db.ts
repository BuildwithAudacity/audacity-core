import pg from 'pg';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';

export function createDb(connectionString: string): Queryable & { end(): Promise<void> } {
  const pool = new pg.Pool({ connectionString });
  return {
    query: async (text, params) => (await pool.query(text, params)) as any,
    end: () => pool.end(),
  };
}
