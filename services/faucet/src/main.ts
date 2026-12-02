import { createServer } from 'node:http';
import pg from 'pg';
import { fundAccount, mintTokens, type FaucetConfig } from './service.ts';

const port = Number(process.env.PORT ?? 3102);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = {
  query: async (text: string, params?: unknown[]) => ({ rows: (await pool.query(text, params)).rows }),
} as any;
const config: FaucetConfig = {
  rpcUrl: process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org',
  passphrase: process.env.STELLAR_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015',
  issuerSecret: process.env.ISSUER_SECRET || '',
  poolAsset: process.env.POOL_ASSET_ADDRESS || '',
  amount: process.env.TEST_MINT_AMOUNT || '50000000000',
};

createServer(async (req, res) => {
  try {
    if (req.headers['x-faucet-secret'] !== process.env.FAUCET_SECRET) {
      res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":"unauthorized"}'); return;
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const wallet = String((JSON.parse(raw || '{}') as { wallet?: string }).wallet ?? '');
    let payload: unknown;
    if (req.url === '/fund') payload = await fundAccount(wallet, config);
    else if (req.url === '/mint') payload = await mintTokens(wallet, config, db);
    else { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not found"}'); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  } catch (error) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: String(error) }));
  }
}).listen(port, () => console.log(`faucet listening on ${port}`));
