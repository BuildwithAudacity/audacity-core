import { createDb } from './db.ts';
import { createApi } from './server.ts';

const port = Number(process.env.PORT ?? 3001);
const db = createDb(process.env.DATABASE_URL ?? 'postgres://audacity:audacity@localhost:5432/audacity');
const server = createApi(db, {
  rpcUrl: process.env.STELLAR_RPC_URL ?? 'http://localhost:8000/rpc',
  networkPassphrase: process.env.STELLAR_NETWORK_PASSPHRASE ?? 'Standalone Network ; February 2017',
  webhookSecret: process.env.KYC_WEBHOOK_SECRET,
  personaApiKey: process.env.PERSONA_API_KEY,
  personaWebhookSecret: process.env.PERSONA_WEBHOOK_SECRET,
  personaTemplateId: process.env.PERSONA_TEMPLATE_ID,
  opsAddress: process.env.OPS_ADDRESS,
  originatorAddress: process.env.ORIGINATOR_ADDRESS,
  indexerIngestUrl: process.env.INDEXER_INGEST_URL,
  indexerIngestSecret: process.env.INDEXER_INGEST_SECRET,
});

server.listen(port, () => console.log(`api listening on ${port}`));
