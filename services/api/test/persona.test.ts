import { createHmac } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.ts';
import { createApi } from '../src/server.ts';

const db = createDb(process.env.TEST_DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity_test');
const server = createApi(db, {
  rpcUrl: 'http://localhost:8000/rpc',
  networkPassphrase: 'Standalone Network ; February 2017',
  personaWebhookSecret: 'persona-test-secret',
});

await new Promise<void>((resolve) => server.listen(0, resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('no port');
const base = `http://127.0.0.1:${address.port}`;

function signature(raw: string, timestamp: string): string {
  return createHmac('sha256', 'persona-test-secret').update(`${timestamp}.${raw}`).digest('hex');
}

test('Persona webhook maps approved inquiry to passed KYC', async () => {
  await db.query("DELETE FROM kyc_records WHERE wallet = 'GPERSONA'");
  const raw = JSON.stringify({
    data: {
      type: 'event', id: 'evt_123',
      attributes: {
        name: 'inquiry.approved',
        payload: { data: { id: 'inq_123', attributes: { 'reference-id': 'GPERSONA', status: 'approved' } } },
      },
    },
  });
  const t = '1700000000';
  const unsigned = await fetch(`${base}/kyc/webhook`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: raw,
  });
  assert.equal(unsigned.status, 401);

  const signed = await fetch(`${base}/kyc/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'persona-signature': `t=${t},v1=${signature(raw, t)}` },
    body: raw,
  });
  assert.equal(signed.status, 200);
  assert.deepEqual(await signed.json(), { ok: true, wallet: 'GPERSONA', status: 'passed' });

  const kyc = await db.query('SELECT status, provider_ref FROM kyc_records WHERE wallet = $1', ['GPERSONA']);
  assert.equal(kyc.rows[0].status, 'passed');
  assert.equal(kyc.rows[0].provider_ref, 'inq_123');
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});
