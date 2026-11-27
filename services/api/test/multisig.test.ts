import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Account, Contract, Keypair, TransactionBuilder,
} from '@stellar/stellar-sdk';
import { createDb } from '../src/db.ts';
import { createApi } from '../src/server.ts';

const passphrase = 'Standalone Network ; February 2017';
const db = createDb(process.env.TEST_DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity_test');
const server = createApi(db, { rpcUrl: 'http://localhost:8000/rpc', networkPassphrase: passphrase });

await new Promise<void>((resolve) => server.listen(0, resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('no port');
const base = `http://127.0.0.1:${address.port}`;

test('/tx/combine merges two signatures on SDK v17 decorated XDRs', async () => {
  const kp1 = Keypair.random();
  const kp2 = Keypair.random();
  const unsigned = new TransactionBuilder(new Account(kp1.publicKey(), '0'), {
    fee: '100', networkPassphrase: passphrase,
  })
    .addOperation(new Contract('CBZPY2NZQQ7S4HDPZ5U44VXZLUCTORCP4HN5O3ZPWPBT3H3JRKVKVUI7').call('noop'))
    .setTimeout(60)
    .build()
    .toXDR();

  const signed = [kp1, kp2].map((kp) => {
    const tx = TransactionBuilder.fromXDR(unsigned, passphrase);
    tx.sign(kp);
    return tx.toXDR();
  });

  const response = await fetch(`${base}/tx/combine`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ signedXdrs: signed }),
  });
  assert.equal(response.status, 200);
  const { xdr } = await response.json() as { xdr: string };
  const combined = TransactionBuilder.fromXDR(xdr, passphrase);
  assert.equal(combined.signatures.length, 2);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});
