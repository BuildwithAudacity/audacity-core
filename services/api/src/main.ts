import { createDb } from './db.ts';
import { createApi } from './server.ts';

const port = Number(process.env.PORT ?? 3001);
const db = createDb(process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity');
const server = createApi(db, {
  rpcUrl: process.env.STELLAR_RPC_URL ?? 'http://localhost:8000/rpc',
  networkPassphrase: process.env.STELLAR_NETWORK_PASSPHRASE ?? 'Standalone Network ; February 2017',
  webhookSecret: process.env.KYC_WEBHOOK_SECRET,
});

server.listen(port, () => console.log(`api listening on ${port}`));
