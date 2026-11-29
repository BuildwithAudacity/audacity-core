import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.ts';
import { createApi } from '../src/server.ts';

process.env.POOL_1_ADDRESS = 'CPOOL1';
process.env.POOL_2_ADDRESS = 'CPOOL2';
process.env.ORIGINATOR_POOLS = 'CPOOL1,CPOOL2';
process.env.OPS_ADDRESS = 'GOPS';

const db = createDb(process.env.TEST_DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity_test');
const server = createApi(db, {
  rpcUrl: 'http://localhost:8000/rpc',
  networkPassphrase: 'Test SDF Network ; September 2015',
});

await new Promise<void>((resolve) => server.listen(0, resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('no port');
const base = `http://127.0.0.1:${address.port}`;

test('/config exposes originator pool scope and default', async () => {
  const config = await fetch(`${base}/config`).then((r) => r.json()) as {
    originatorPools: string[]; defaultPool: string;
  };
  assert.deepEqual(config.originatorPools, ['CPOOL1', 'CPOOL2']);
  assert.equal(config.defaultPool, 'CPOOL1');
});

test('/positions and /requests filter by pool and wallet', async () => {
  const wallet = 'GINVESTOR';
  await db.query(
    "INSERT INTO pools (address, config_json, asset, originator, created_at) VALUES ('CPOOL1','{}','CASSET','GSPV',0) ON CONFLICT (address) DO NOTHING",
  );
  await db.query('DELETE FROM positions WHERE pool = $1 AND wallet = $2', ['CPOOL1', wallet]);
  await db.query('DELETE FROM requests WHERE pool = $1 AND wallet = $2', ['CPOOL1', wallet]);
  await db.query(
    'INSERT INTO positions (pool, wallet, tranche, shares) VALUES ($1,$2,$3,$4)',
    ['CPOOL1', wallet, 'Senior', '10000000000'],
  );
  await db.query(
    `INSERT INTO requests (id, pool, wallet, tranche, kind, amount, filled, status, day)
     VALUES ($1,$2,$3,$4,$5,$6,0,$7,0)`,
    ['999001', 'CPOOL1', wallet, 'Senior', 'deposit', '10000000000', 'pending'],
  );

  const positions = await fetch(`${base}/positions?pool=CPOOL1&wallet=${wallet}`).then((r) => r.json()) as Array<{ shares: string }>;
  assert.equal(positions.length, 1);
  assert.equal(positions[0].shares, '10000000000');

  const requests = await fetch(`${base}/requests?pool=CPOOL1&wallet=${wallet}`).then((r) => r.json()) as Array<{ kind: string }>;
  assert.equal(requests.length, 1);
  assert.equal(requests[0].kind, 'deposit');

  const other = await fetch(`${base}/requests?pool=CPOOL2&wallet=${wallet}`).then((r) => r.json()) as unknown[];
  assert.equal(other.length, 0);
});

test('/health reports indexer lag from consumed position', async () => {
  await db.query('CREATE TABLE IF NOT EXISTS indexer_state (id INTEGER PRIMARY KEY, consumed_ledger BIGINT NOT NULL, updated_at BIGINT NOT NULL)');
  await db.query('INSERT INTO indexer_state (id, consumed_ledger, updated_at) VALUES (1, 1000, 0) ON CONFLICT (id) DO UPDATE SET consumed_ledger = 1000');
  const health = await fetch(`${base}/health`).then((r) => r.json()) as {
    indexerLedger: number; chainLedger: number; lag: number;
  };
  assert.equal(health.indexerLedger, 1000);
  assert.ok(health.chainLedger >= 1000);
  assert.equal(health.lag, health.chainLedger - 1000);
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});
