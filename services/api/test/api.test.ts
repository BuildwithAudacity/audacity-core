import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.ts';
import { createApi } from '../src/server.ts';

const db = createDb(process.env.TEST_DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity_test');
const server = createApi(db, {
  rpcUrl: 'http://localhost:8000/rpc',
  networkPassphrase: 'Standalone Network ; February 2017',
  webhookSecret: 'test-secret',
});

await new Promise<void>((resolve) => server.listen(0, resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('no port');
const base = `http://127.0.0.1:${address.port}`;

test('API serves reads, KYC webhook and document hashes', async () => {
  await db.query('TRUNCATE kyc_records, documents RESTART IDENTITY CASCADE');
  await db.query(
    `INSERT INTO pools (address, config_json, asset, originator, created_at)
     VALUES ('CPOOL', '{}', 'CASSET', 'SPV', 0) ON CONFLICT (address) DO NOTHING`,
  );
  await db.query(
    `INSERT INTO invoices (id, pool, originator, seller_ref, shipper_id, invoice_number,
       face_value_local, fx_rate, face_value, issue_date, due_date, doc_hash, status,
       advance, repaid, updated_at)
     VALUES (1, 'CPOOL', 'SPV', 'Trucki', 'SHIP-A', 'TRK-001', 150000000, 1500,
       1000000000000, 1700000000, 1702592000, 'hash-1', 'Funded', 85000000000, 0, 0)
     ON CONFLICT (id) DO NOTHING`,
  );

  const health = await fetch(`${base}/health`).then((r) => r.json()) as any;
  assert.equal(health.status, 'ok');

  const unauthorized = await fetch(`${base}/kyc/webhook`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet: 'GWALLET', status: 'approved' }),
  });
  assert.equal(unauthorized.status, 401);

  const webhook = await fetch(`${base}/kyc/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-webhook-secret': 'test-secret' },
    body: JSON.stringify({ wallet: 'GWALLET', status: 'approved', providerRef: 'ref-1' }),
  });
  assert.equal(webhook.status, 200);
  assert.deepEqual(await webhook.json(), { ok: true, wallet: 'GWALLET', status: 'passed' });

  const kyc = await fetch(`${base}/kyc/GWALLET`).then((r) => r.json()) as any;
  assert.equal(kyc.status, 'passed');
  assert.equal(kyc.provider_ref, 'ref-1');

  const badDoc = await fetch(`${base}/documents`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ invoiceId: 1, sha256: 'not-a-hash' }),
  });
  assert.equal(badDoc.status, 400);

  const goodDoc = await fetch(`${base}/documents`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      invoiceId: 1, objectKey: 'invoices/1.pdf', sha256: 'a'.repeat(64),
      mime: 'application/pdf', uploadedBy: 'ops',
    }),
  });
  assert.equal(goodDoc.status, 201);
  assert.equal((await goodDoc.json() as any).sha256, 'a'.repeat(64));

  const content = Buffer.from('invoice bundle contents');
  const expectedHash = createHash('sha256').update(content).digest('hex');
  const hashedDoc = await fetch(`${base}/documents`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      invoiceId: 1, fileName: 'invoice.pdf', mime: 'application/pdf',
      contentBase64: content.toString('base64'), uploadedBy: 'originator',
    }),
  });
  assert.equal(hashedDoc.status, 201);
  const hashed = await hashedDoc.json() as { sha256: string; objectKey: string };
  assert.equal(hashed.sha256, expectedHash);
  assert.equal(hashed.objectKey, 'invoice.pdf');

  const draft = await fetch(`${base}/documents`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      invoiceId: 999999, fileName: 'draft.pdf', mime: 'application/pdf',
      contentBase64: content.toString('base64'), uploadedBy: 'originator',
    }),
  });
  assert.equal(draft.status, 201);
  assert.equal((await draft.json() as { linked: boolean }).linked, false);

  const pools = await fetch(`${base}/pools`).then((r) => r.json());
  assert.ok(Array.isArray(pools));
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});
