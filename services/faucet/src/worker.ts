// Testnet faucet Worker. Holds only the mock-USDT issuer key.
import pg from 'pg';
import { fundAccount, mintTokens, type FaucetConfig } from './service.ts';

interface Env {
  HYPERDRIVE: { connectionString: string };
  ISSUER_SECRET?: string;
  SECOND_ISSUER_SECRET?: string;
  FAUCET_SECRET?: string;
  STELLAR_RPC_URL?: string;
  STELLAR_NETWORK_PASSPHRASE?: string;
  POOL_ASSET_ADDRESS?: string;
  SECOND_TEST_ASSET_ADDRESS?: string;
  TEST_MINT_AMOUNT?: string;
}

function error(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') return error(405, 'method not allowed');
    if (!env.FAUCET_SECRET || request.headers.get('x-faucet-secret') !== env.FAUCET_SECRET) {
      return error(401, 'unauthorized');
    }
    const url = new URL(request.url);
    let wallet = '';
    let requestedAsset = '';
    try {
      const body = await request.json() as { wallet?: string; asset?: string };
      wallet = String(body.wallet ?? '');
      requestedAsset = String(body.asset ?? '').trim();
    } catch { /* handled by validation below */ }
    if (!/^G[A-Z2-7]{55}$/.test(wallet)) return error(400, 'invalid wallet address');

    const isSecondAsset = Boolean(
      requestedAsset && env.SECOND_TEST_ASSET_ADDRESS && requestedAsset === env.SECOND_TEST_ASSET_ADDRESS,
    );
    if (
      url.pathname === '/mint' &&
      requestedAsset &&
      !isSecondAsset &&
      requestedAsset !== env.POOL_ASSET_ADDRESS
    ) {
      return error(400, 'unsupported faucet asset');
    }

    const config: FaucetConfig = {
      rpcUrl: env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org',
      passphrase: env.STELLAR_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015',
      issuerSecret: isSecondAsset ? (env.SECOND_ISSUER_SECRET || '') : (env.ISSUER_SECRET || ''),
      poolAsset: isSecondAsset ? (env.SECOND_TEST_ASSET_ADDRESS || '') : (env.POOL_ASSET_ADDRESS || ''),
      amount: env.TEST_MINT_AMOUNT || '50000000000',
    };
    const pool = new pg.Pool({ connectionString: env.HYPERDRIVE.connectionString });
    const db = {
      query: async (text: string, params?: unknown[]) => ({ rows: (await pool.query(text, params)).rows }),
      end: () => pool.end(),
    } as any;

    try {
      if (url.pathname === '/fund') return Response.json(await fundAccount(wallet, config));
      if (url.pathname === '/mint') return Response.json(await mintTokens(wallet, config, db));
      return error(404, 'not found');
    } catch (e) {
      return error(500, String(e));
    } finally {
      await db.end().catch(() => {});
    }
  },
};
