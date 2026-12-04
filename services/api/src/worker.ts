// Cloudflare Worker entrypoint for the REST API.
// Reuses the same route handler as the Node server; no signing keys are held here.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiHandler } from './server.ts';
import { createDb } from './db.ts';

interface HyperdriveBinding { connectionString: string }
interface Env {
  HYPERDRIVE: HyperdriveBinding;
  DOCUMENTS_BUCKET?: {
    put(key: string, value: Uint8Array | ArrayBuffer | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
    get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
  };
  [key: string]: unknown;
}

function envValue(env: Env, key: string): string {
  const fromBinding = env[key];
  return typeof fromBinding === 'string' ? fromBinding : process.env[key] ?? '';
}

function toNodeRequest(request: Request): IncomingMessage {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => { headers[key] = value; });
  const body = request.method === 'GET' || request.method === 'HEAD' ? '' : request.text();
  return {
    method: request.method,
    url: request.url,
    headers,
    async *[Symbol.asyncIterator]() {
      if (body) yield await body;
    },
  } as unknown as IncomingMessage;
}

function toResponse(): { res: ServerResponse; done: Promise<Response> } {
  let status = 200;
  let headers: Record<string, string> = {};
  let resolve!: (response: Response) => void;
  const done = new Promise<Response>((r) => { resolve = r; });
  const res = {
    writeHead(nextStatus: number, nextHeaders?: Record<string, string>) {
      status = nextStatus;
      headers = { ...headers, ...(nextHeaders ?? {}) };
      return this;
    },
    end(payload?: string | Uint8Array) {
      const bodyInit = payload instanceof Uint8Array
        ? new Uint8Array(payload)
        : (payload ?? '');
      resolve(new Response(bodyInit, { status, headers }));
    },
  } as unknown as ServerResponse;
  return { res, done };
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const db = createDb(env.HYPERDRIVE.connectionString);
    const handler = createApiHandler(db, {
      rpcUrl: envValue(env, 'STELLAR_RPC_URL') || 'https://soroban-testnet.stellar.org',
      networkPassphrase: envValue(env, 'STELLAR_NETWORK_PASSPHRASE') || 'Test SDF Network ; September 2015',
      webhookSecret: envValue(env, 'KYC_WEBHOOK_SECRET'),
      personaApiKey: envValue(env, 'PERSONA_API_KEY'),
      personaWebhookSecret: envValue(env, 'PERSONA_WEBHOOK_SECRET'),
      personaTemplateId: envValue(env, 'PERSONA_TEMPLATE_ID'),
      personaKybTemplateId: envValue(env, 'PERSONA_KYB_TEMPLATE_ID'),
      opsAddress: envValue(env, 'OPS_ADDRESS'),
      adminMultisigAddress: envValue(env, 'ADMIN_MULTISIG_ADDRESS'),
      originatorAddress: envValue(env, 'ORIGINATOR_ADDRESS'),
      indexerIngestUrl: envValue(env, 'INDEXER_INGEST_URL'),
      indexerIngestSecret: envValue(env, 'INDEXER_INGEST_SECRET'),
      faucetUrl: envValue(env, 'FAUCET_URL'),
      faucetSecret: envValue(env, 'FAUCET_SECRET'),
      authSecret: envValue(env, 'AUTH_SECRET') || envValue(env, 'INDEXER_INGEST_SECRET') || envValue(env, 'FAUCET_SECRET'),
      poolAssetAddress: envValue(env, 'POOL_ASSET_ADDRESS'),
      r2Bucket: env.DOCUMENTS_BUCKET,
      waitUntil: ctx.waitUntil.bind(ctx),
    });
    const { res, done } = toResponse();
    await handler(toNodeRequest(request), res);
    const response = await done;
    await db.end().catch(() => {});
    return response;
  },
};
