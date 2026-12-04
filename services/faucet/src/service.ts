// Testnet-only faucet: fund XLM and mint capped mock USDT to a tester's wallet.
// It holds only a dedicated test-asset issuer key, never a user/admin key.

import {
  Account, Contract, Keypair, nativeToScVal, rpc, TransactionBuilder,
} from '@stellar/stellar-sdk';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';

export interface FaucetConfig {
  rpcUrl: string;
  passphrase: string;
  issuerSecret: string;
  poolAsset: string;
  amount: string;
}

const WALLET = /^G[A-Z2-7]{55}$/;

function checkWallet(wallet: string): void {
  if (!WALLET.test(wallet)) throw new Error('invalid wallet address');
}

function server(config: FaucetConfig): rpc.Server {
  return new rpc.Server(config.rpcUrl, { allowHttp: true });
}

export async function fundAccount(wallet: string, config: FaucetConfig): Promise<{ funded: boolean }> {
  checkWallet(wallet);
  const rpcServer = server(config);
  try {
    await rpcServer.getAccount(wallet);
    return { funded: false };
  } catch {
    const response = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(wallet)}`);
    if (!response.ok) throw new Error(`friendbot failed: HTTP ${response.status}`);
    return { funded: true };
  }
}

export async function mintTokens(
  wallet: string,
  config: FaucetConfig,
  db: Queryable,
): Promise<{ minted: boolean; amount: string; hash?: string }> {
  checkWallet(wallet);
  if (!config.issuerSecret || !config.poolAsset) throw new Error('faucet is not configured');

  const granted = await db.query(
    `INSERT INTO faucet_grants (wallet, asset, amount, created_at)
     VALUES ($1, $2, $3, $4) ON CONFLICT (wallet, asset) DO NOTHING RETURNING wallet`,
    [wallet, config.poolAsset, config.amount, Date.now()],
  );
  if (!granted.rows.length) return { minted: false, amount: config.amount };

  try {
    const issuer = Keypair.fromSecret(config.issuerSecret);
    const rpcServer = server(config);
    const account = await rpcServer.getAccount(issuer.publicKey());
    const tx = new TransactionBuilder(new Account(issuer.publicKey(), account.sequenceNumber()), {
      fee: '1000', networkPassphrase: config.passphrase,
    })
      .addOperation(new Contract(config.poolAsset).call(
        'mint',
        nativeToScVal(wallet, { type: 'address' }),
        nativeToScVal(BigInt(config.amount), { type: 'i128' }),
      ))
      .setTimeout(60)
      .build();
    const simulation = await rpcServer.simulateTransaction(tx) as any;
    if (rpc.Api.isSimulationError(simulation)) {
      throw new Error(`mint simulation failed: ${String(simulation.error)}`);
    }
    const assembled = rpc.assembleTransaction(tx, simulation).build();
    assembled.sign(issuer);
    const ready = assembled as any;
    const result = await rpcServer.sendTransaction(ready) as any;
    const hash = String(result.hash ?? '');
    if (!hash) throw new Error(`mint transaction returned no hash: ${JSON.stringify(result)}`);
    if (String(result.status) !== 'PENDING') {
      throw new Error(`mint transaction rejected: ${JSON.stringify(result)}`);
    }
    for (let i = 0; i < 40; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const confirmed = await rpcServer.getTransaction(hash) as any;
      const status = String(confirmed?.status ?? 'NOT_FOUND');
      if (status === 'SUCCESS') return { minted: true, amount: config.amount, hash };
      if (status === 'FAILED') throw new Error('mint transaction failed onchain');
    }
    throw new Error(`mint transaction ${hash} did not confirm in time`);
  } catch (error) {
    await db.query('DELETE FROM faucet_grants WHERE wallet = $1 AND asset = $2', [wallet, config.poolAsset]);
    throw error;
  }
}
