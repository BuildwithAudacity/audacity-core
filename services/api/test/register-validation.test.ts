import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.ts';
import { createApi } from '../src/server.ts';

const passphrase = 'Standalone Network ; February 2017';
const db = createDb(process.env.TEST_DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity_test');
const server = createApi(db, { rpcUrl: 'http://localhost:8000/rpc', networkPassphrase: passphrase });

await new Promise<void>((resolve) => server.listen(0, resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('no port');
const base = `http://127.0.0.1:${address.port}`;

function body(reference: string) {
  return JSON.stringify({
    source: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    contract: 'CBZPY2NZQQ7S4HDPZ5U44VXZLUCTORCP4HN5O3ZPWPBT3H3JRKVKVUI7',
    method: 'register',
    args: [
      { type: 'address', value: 'CCZG4PSQAAXHBEJSPQWVXJ7SIK46WHL7WW6ZLW6CGSSW3LKQE3VF5CXA' },
      { type: 'address', value: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF' },
      { type: 'string', value: 'Trucki' },
      { type: 'string', value: 'SHIP-A' },
      { type: 'string', value: reference },
      { type: 'i128', value: '150000000' },
      { type: 'u64', value: '1700000000' },
      { type: 'u64', value: '1703888000' },
      { type: 'bytes32', value: '8d0f6a14035417e0a7c9add1e859921f37b330800f1f71e36b017436cbd14d11' },
    ],
  });
}

test('/tx/build rejects malformed invoice references before signing', async () => {
  const bad = await fetch(`${base}/tx/build`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: body('bad ref!'),
  });
  assert.equal(bad.status, 400);
  const error = await bad.json() as { error: string };
  assert.match(error.error, /Invoice reference/);

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});
