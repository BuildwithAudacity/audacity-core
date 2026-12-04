// REST API for apps and ops. It builds unsigned XDR and never holds a signing key.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createServer as httpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {
  Account, Address, Contract, Keypair, Networks, Transaction, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';
import { normalizeKycWebhook, normalizePersonaWebhook } from '@audacity/shared/src/phase2/kyc.ts';
import { currentFxRate } from './fx-rate.ts';

export interface R2BucketLike {
  put(key: string, value: Uint8Array | ArrayBuffer | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
}

export interface ApiOptions {
  rpcUrl: string;
  networkPassphrase: string;
  webhookSecret?: string;
  personaApiKey?: string;
  personaWebhookSecret?: string;
  personaTemplateId?: string;
  personaKybTemplateId?: string;
  opsAddress?: string;
  adminMultisigAddress?: string;
  originatorAddress?: string;
  indexerIngestUrl?: string;
  indexerIngestSecret?: string;
  faucetUrl?: string;
  faucetSecret?: string;
  authSecret?: string;
  poolAssetAddress?: string;
  r2Bucket?: R2BucketLike;
  waitUntil?: (promise: Promise<unknown>) => void;
}

type TxArg = { type: string; value: string | number | boolean | Record<string, unknown> };

/** Struct/map argument: each field is sent as a typed descriptor from the UI. */
function toStructScVal(value: Record<string, unknown>): unknown {
  // Soroban requires ScMap keys to be sorted lexicographically by symbol.
  const entries = Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, descriptor]) => {
      const d = descriptor as { type: string; value: string | number | boolean };
      return new xdr.ScMapEntry({
        key: nativeToScVal(key, { type: 'symbol' }),
        val: toScVal(d) as any,
      });
    });
  return xdr.ScVal.scvMap(entries);
}

export function toScVal(arg: TxArg): unknown {
  switch (arg.type) {
    case 'address': return nativeToScVal(String(arg.value), { type: 'address' });
    case 'i128': return nativeToScVal(BigInt(String(arg.value)), { type: 'i128' });
    case 'u64': return nativeToScVal(BigInt(String(arg.value)), { type: 'u64' });
    case 'u32': return nativeToScVal(Number(arg.value), { type: 'u32' });
    case 'symbol': return nativeToScVal(String(arg.value), { type: 'symbol' });
    case 'string': return nativeToScVal(String(arg.value), { type: 'string' });
    // Soroban contracttype enums are encoded as a one-element vector of symbols.
    case 'enum': return xdr.ScVal.scvVec([nativeToScVal(String(arg.value), { type: 'symbol' }) as any]);
    case 'bool': return nativeToScVal(arg.value === true || arg.value === 'true');
    case 'bytes32':
      return nativeToScVal(Buffer.from(String(arg.value).replace(/^0x/, ''), 'hex'), { type: 'bytes' });
    case 'address[]':
      return nativeToScVal(
        String(arg.value).split(',').map((v) => v.trim()).filter(Boolean),
        { type: ['address'] },
      );
    case 'string[]':
      return nativeToScVal(
        Array.isArray(arg.value) ? arg.value.map(String) : String(arg.value).split(',').map((v) => v.trim()).filter(Boolean),
        { type: ['string'] },
      );
    case 'struct': return toStructScVal(arg.value as Record<string, unknown>);
    default: return nativeToScVal(String(arg.value));
  }
}

async function rawBody(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<string> {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (raw.length > maxBytes) throw new Error('body too large');
  return raw;
}

async function body(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<unknown> {
  const raw = await rawBody(req, maxBytes);
  return raw ? JSON.parse(raw) : {};
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization, x-webhook-secret, x-source',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};

function verifySep43Signature(wallet: string, message: string, signedMessage: string): boolean {
  try {
    const kp = Keypair.fromPublicKey(wallet);
    const digest = createHash('sha256')
      .update(Buffer.concat([Buffer.from('Stellar Signed Message:\n', 'utf8'), Buffer.from(message, 'utf8')]))
      .digest();
    const raw = Buffer.from(signedMessage, 'base64');
    if (raw.length === 64 && kp.verify(digest, raw)) return true;
    const nested = Buffer.from(raw.toString('utf8'), 'base64');
    if (nested.length === 64 && kp.verify(digest, nested)) return true;
    if (raw.length === 64 && kp.verify(Buffer.from(message, 'utf8'), raw)) return true;
    return false;
  } catch {
    return false;
  }
}

interface AuthSession {
  wallet: string;
  roles: string[];
  exp: number;
}

function signSessionToken(session: AuthSession, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function parseSessionToken(token: string, secret: string): AuthSession | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = createHmac('sha256', secret).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthSession;
    if (!parsed.wallet || !Array.isArray(parsed.roles) || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Verify any Persona HMAC signature set over `<timestamp>.<raw body>`. */
function validPersonaSignature(header: string, raw: string, secret: string): boolean {
  try {
    return header.split(' ').some((pair) => {
      const t = pair.split(',')[0].split('=')[1];
      const signature = pair.split('v1=')[1]?.split(',')[0];
      if (!t || !signature) return false;
      const expected = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
      const a = Buffer.from(expected, 'hex');
      const b = Buffer.from(signature, 'hex');
      return a.length === b.length && timingSafeEqual(a, b);
    });
  } catch { return false; }
}

function json(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json',
    ...CORS_HEADERS,
  });
  res.end(JSON.stringify(payload));
}

function binary(res: ServerResponse, status: number, data: Uint8Array, mime: string, filename?: string): void {
  const safeName = (filename || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
  res.writeHead(status, {
    'content-type': mime || 'application/octet-stream',
    'content-disposition': `inline; filename="${safeName}"`,
    'cache-control': 'private, max-age=300',
    ...CORS_HEADERS,
  });
  res.end(data);
}

export function createApiHandler(db: Queryable, options: ApiOptions) {
  const stellar = new rpc.Server(options.rpcUrl, { allowHttp: true });
  const passphrase = options.networkPassphrase || Networks.TESTNET;

  /** Ask the indexer to catch up immediately after an onchain write. */
  async function triggerIngest(ledger = 0): Promise<boolean | 'queued'> {
    if (!options.indexerIngestUrl || !options.indexerIngestSecret) return false;
    const task = (async (): Promise<boolean> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const response = await fetch(options.indexerIngestUrl!, {
          method: 'POST',
          headers: {
            'x-ingest-secret': options.indexerIngestSecret!,
            'content-type': 'application/json',
          },
          body: ledger > 0 ? JSON.stringify({ ledger }) : '{}',
          signal: controller.signal,
        });
        return response.ok;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    })();
    if (options.waitUntil) {
      options.waitUntil(task);
      // Wait briefly (up to 5s) so normal single-ledger ingests land in Postgres
      // before /tx/submit returns; slow ingests finish in the background via waitUntil.
      const raced = await Promise.race<boolean | 'queued'>([
        task,
        new Promise<'queued'>((resolve) => setTimeout(() => resolve('queued'), 5_000)),
      ]);
      return raced;
    }
    return task;
  }

  /** Read a pool's live config + paused flag by simulating the contract's view methods. */
  async function readPoolConfig(pool: string): Promise<Record<string, unknown>> {
    const source = options.opsAddress || options.originatorAddress || pool;
    const account = await stellar.getAccount(source);
    const seq = account.sequenceNumber();
    const tx = new TransactionBuilder(new Account(source, seq), {
      fee: '100', networkPassphrase: passphrase,
    })
      .addOperation(new Contract(pool).call('config'))
      .setTimeout(60)
      .build();
    const simulation = await stellar.simulateTransaction(tx) as any;
    if (rpc.Api.isSimulationError(simulation)) throw new Error(String(simulation.error));
    const cfg = JSON.parse(JSON.stringify(scValToNative(simulation.result.retval), (_, v) => typeof v === 'bigint' ? v.toString() : v)) as Record<string, unknown>;
    let paused = false;
    try {
      const pauseTx = new TransactionBuilder(new Account(source, seq), {
        fee: '100', networkPassphrase: passphrase,
      })
        .addOperation(new Contract(pool).call('paused'))
        .setTimeout(60)
        .build();
      const pauseSim = await stellar.simulateTransaction(pauseTx) as any;
      if (!rpc.Api.isSimulationError(pauseSim)) {
        paused = Boolean(scValToNative(pauseSim.result.retval));
      }
    } catch { /* older pools without paused() default to false */ }
    return { ...cfg, paused };
  }

  /** Read a vault token's public metadata by simulating its view methods. */
  async function vaultMeta(address: string): Promise<{ symbol: string; name: string; decimals: number }> {
    const source = options.opsAddress || options.originatorAddress || '';
    const empty = { symbol: '', name: '', decimals: 7 };
    if (!source) return empty;
    async function call(method: string): Promise<unknown> {
      const account = await stellar.getAccount(source);
      const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
        fee: '100', networkPassphrase: passphrase,
      })
        .addOperation(new Contract(address).call(method))
        .setTimeout(60)
        .build();
      const simulation = await stellar.simulateTransaction(tx) as any;
      if (rpc.Api.isSimulationError(simulation)) throw new Error(String(simulation.error ?? 'simulation failed'));
      return scValToNative(simulation.result.retval);
    }
    try {
      return {
        symbol: String(await call('symbol') ?? ''),
        name: String(await call('name') ?? ''),
        decimals: Number(await call('decimals') ?? 7),
      };
    } catch {
      return empty;
    }
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;

      // A 204 must have no body; the Worker Response constructor rejects a
      // 204 with a payload, which made every CORS preflight fail.
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          ...CORS_HEADERS,
          'access-control-max-age': '86400',
        });
        res.end();
        return;
      }

      const authSecret = options.authSecret || options.indexerIngestSecret || options.faucetSecret || '';
      const requireWalletAuth = Boolean(authSecret);

      async function rolesForWallet(wallet: string): Promise<string[]> {
        const roles = new Set<string>(['investor']);
        if (options.opsAddress && wallet === options.opsAddress) roles.add('ops');
        if (options.adminMultisigAddress && wallet === options.adminMultisigAddress) roles.add('admin');
        if (options.originatorAddress && wallet === options.originatorAddress) roles.add('originator');
        try {
          const { rows } = await db.query('SELECT 1 FROM pool_originators WHERE originator = $1 LIMIT 1', [wallet]);
          if (rows.length) roles.add('originator');
        } catch { /* table may not exist in older local test DBs */ }
        return [...roles];
      }

      function readSession(): AuthSession | null {
        if (!authSecret) return null;
        const authz = String(req.headers.authorization ?? '');
        const bearer = authz.startsWith('Bearer ') ? authz.slice(7).trim() : '';
        const queryTok = url.searchParams.get('token') ?? '';
        const token = bearer || queryTok;
        return token ? parseSessionToken(token, authSecret) : null;
      }

      function assertRole(allowed: string[], matchWallet?: string): AuthSession | null {
        if (!requireWalletAuth) return { wallet: matchWallet ?? options.opsAddress ?? 'dev', roles: ['ops', 'admin', 'originator', 'investor'], exp: Date.now() + 3600_000 };
        const session = readSession();
        if (!session) {
          json(res, 401, { error: 'Wallet sign-in required. Sign the verification message in Varial to continue.' });
          return null;
        }
        const hasRole = allowed.some((r) => session.roles.includes(r));
        const isSelf = Boolean(matchWallet && session.wallet === matchWallet);
        if (!hasRole && !isSelf) {
          json(res, 403, { error: `Wallet ${session.wallet.slice(0, 6)}… is not authorized for this action.` });
          return null;
        }
        return session;
      }

      if (path === '/auth/session') {
        if (req.method === 'GET') {
          const session = readSession();
          if (!session) { json(res, 401, { authenticated: false }); return; }
          json(res, 200, { authenticated: true, wallet: session.wallet, roles: session.roles, expiresAt: session.exp });
          return;
        }
        if (req.method === 'POST') {
          const b = await body(req) as Record<string, unknown>;
          const wallet = String(b.wallet ?? '').trim();
          const timestamp = Number(b.timestamp ?? 0);
          const signature = String(b.signature ?? '').trim();
          if (!wallet || !signature || !Number.isFinite(timestamp)) {
            json(res, 400, { error: 'wallet, timestamp, and signature are required' }); return;
          }
          if (Math.abs(Date.now() - timestamp) > 5 * 60_000) {
            json(res, 401, { error: 'Sign-in timestamp expired. Please try again.' }); return;
          }
          const message = `audacity-auth:${wallet}:${timestamp}`;
          if (!verifySep43Signature(wallet, message, signature)) {
            json(res, 401, { error: 'Invalid wallet signature.' }); return;
          }
          const roles = await rolesForWallet(wallet);
          const exp = Date.now() + 12 * 3600_000;
          const secret = authSecret || 'audacity-dev-auth';
          const token = signSessionToken({ wallet, roles, exp }, secret);
          json(res, 200, { token, wallet, roles, expiresAt: exp });
          return;
        }
      }

      if (req.method === 'GET' && path === '/') {
        json(res, 200, {
          service: 'audacity-api',
          status: 'ok',
          note: 'This is a JSON API, not a website. Use the apps on ports 3000/3011/3012/3013, or try one of the endpoints.',
          endpoints: [
            '/health', '/config', '/pools', '/pools/:address', '/pool-config', '/invoices', '/epochs',
            '/stats/:originator', '/kyc/:wallet', '/positions', '/requests',
            '/fx-rate', '/tx/build', '/tx/submit',
          ],
        });
        return;
      }

      if (req.method === 'GET' && path === '/health') {
        let indexerLedger = 0;
        try {
          const { rows } = await db.query('SELECT consumed_ledger FROM indexer_state WHERE id = 1');
          indexerLedger = Number(rows[0]?.consumed_ledger ?? 0);
        } catch {
          const { rows } = await db.query('SELECT COALESCE(MAX(ledger), 0)::bigint AS ledger FROM events');
          indexerLedger = Number(rows[0]?.ledger ?? 0);
        }
        let chainLedger = indexerLedger;
        try { chainLedger = Number((await stellar.getLatestLedger()).sequence); } catch { /* RPC unavailable */ }
        json(res, 200, {
          status: 'ok',
          chain: options.rpcUrl,
          indexerLedger,
          chainLedger,
          lag: Math.max(0, chainLedger - indexerLedger),
        });
        return;
      }

      if (req.method === 'GET' && path === '/config') {
        const assignments: Record<string, string[]> = {};
        try {
          const { rows } = await db.query('SELECT pool, originator FROM pool_originators ORDER BY pool');
          for (const row of rows) {
            const key = String(row.originator);
            (assignments[key] ??= []).push(String(row.pool));
          }
        } catch { /* table may not exist in an older deployment */ }
        json(res, 200, {
          networkPassphrase: passphrase,
          rpcUrl: options.rpcUrl,
          registry: process.env.REGISTRY_ADDRESS ?? '',
          factory: process.env.FACTORY_ADDRESS ?? '',
          pools: [process.env.POOL_1_ADDRESS, process.env.POOL_2_ADDRESS].filter(Boolean),
          originatorPools: (process.env.ORIGINATOR_POOLS ?? '')
            .split(',').map((v) => v.trim()).filter(Boolean),
          originatorPoolsByAddress: assignments,
          defaultPool: process.env.POOL_1_ADDRESS ?? '',
          admin: process.env.ADMIN_MULTISIG_ADDRESS ?? '',
          ops: process.env.OPS_ADDRESS ?? '',
          keeper: process.env.KEEPER_ADDRESS ?? '',
          poolRules: {
            minTenorDays: Number(process.env.MIN_TENOR_DAYS ?? 30),
            maxTenorDays: Number(process.env.MAX_TENOR_DAYS ?? 90),
          },
          originator: process.env.ORIGINATOR_ADDRESS ?? '',
          poolAsset: process.env.POOL_ASSET_ADDRESS ?? '',
          secondTestAsset: process.env.SECOND_TEST_ASSET_ADDRESS ?? '',
          assetLabels: {
            ...(process.env.POOL_ASSET_ADDRESS ? { [process.env.POOL_ASSET_ADDRESS]: 'Mock USDT' } : {}),
            ...(process.env.SECOND_TEST_ASSET_ADDRESS
              ? { [process.env.SECOND_TEST_ASSET_ADDRESS]: 'Second test asset' }
              : {}),
          },
        });
        return;
      }

      // Pool assignments for multi-originator onboarding. The pool contract
      // already enforces one originator per pool; this is the app-side map.
      if (path === '/originator-pools') {
        if (req.method === 'GET') {
          const originator = url.searchParams.get('originator');
          const { rows } = originator
            ? await db.query(
              'SELECT pool, originator FROM pool_originators WHERE originator = $1 ORDER BY pool',
              [originator],
            )
            : await db.query('SELECT pool, originator FROM pool_originators ORDER BY pool');
          json(res, 200, rows);
          return;
        }
        if (req.method === 'POST') {
          if (!assertRole(['ops', 'admin'])) return;
          const b = await body(req) as Record<string, unknown>;
          const poolAddress = String(b.pool ?? '');
          const originatorAddress = String(b.originator ?? '');
          if (!poolAddress || !originatorAddress) {
            json(res, 400, { error: 'pool and originator are required' }); return;
          }
          await db.query(
            `INSERT INTO pool_originators (pool, originator, assigned_at)
             VALUES ($1, $2, $3)
             ON CONFLICT (pool) DO UPDATE SET originator = EXCLUDED.originator,
               assigned_at = EXCLUDED.assigned_at`,
            [poolAddress, originatorAddress, Date.now()],
          );
          json(res, 200, { ok: true });
          return;
        }
        if (req.method === 'DELETE') {
          if (!assertRole(['ops', 'admin'])) return;
          const b = await body(req) as Record<string, unknown>;
          await db.query('DELETE FROM pool_originators WHERE pool = $1', [String(b.pool ?? '')]);
          json(res, 200, { ok: true });
          return;
        }
      }

      if (path === '/ops/settings') {
        if (req.method === 'GET') {
          try {
            const { rows } = await db.query("SELECT value_json, updated_by, updated_at FROM ops_settings WHERE key = 'fx'");
            const row = rows[0] as { value_json?: { paused?: boolean; reason?: string }; updated_by?: string; updated_at?: string } | undefined;
            json(res, 200, {
              fxPaused: Boolean(row?.value_json?.paused),
              fxPausedReason: row?.value_json?.reason ?? '',
              updatedBy: row?.updated_by ?? '',
              updatedAt: row?.updated_at ? Number(row.updated_at) : 0,
            });
          } catch {
            json(res, 200, { fxPaused: false, fxPausedReason: '', updatedBy: '', updatedAt: 0 });
          }
          return;
        }
        if (req.method === 'POST') {
          const session = assertRole(['ops', 'admin']);
          if (!session) return;
          const b = await body(req) as Record<string, unknown>;
          const fxPaused = Boolean(b.fxPaused);
          const fxPausedReason = String(b.fxPausedReason ?? '').slice(0, 240);
          const now = Date.now();
          await db.query(
            `INSERT INTO ops_settings (key, value_json, updated_by, updated_at)
             VALUES ('fx', $1::jsonb, $2, $3)
             ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json,
               updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
            [JSON.stringify({ paused: fxPaused, reason: fxPausedReason }), session.wallet, now],
          );
          json(res, 200, { fxPaused, fxPausedReason, updatedBy: session.wallet, updatedAt: now });
          return;
        }
      }

      if (path === '/waitlist') {
        if (req.method === 'POST') {
          const b = await body(req, 16 * 1024) as Record<string, unknown>;
          const email = String(b.email ?? '').trim().toLowerCase();
          const product = String(b.product ?? 'truck-pools').trim().toLowerCase().slice(0, 64) || 'truck-pools';
          const source = String(b.source ?? 'audacitydao.com').trim().slice(0, 120) || 'audacitydao.com';
          if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            json(res, 400, { error: 'valid email required' });
            return;
          }
          const now = Date.now();
          const { rows } = await db.query(
            `INSERT INTO waitlist (email, product, source, created_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (email, product) DO NOTHING
             RETURNING id, email, product, created_at`,
            [email, product, source, now],
          );
          const alreadyJoined = rows.length === 0;
          json(res, alreadyJoined ? 200 : 201, {
            ok: true,
            email,
            product,
            alreadyJoined,
            createdAt: Number(rows[0]?.created_at ?? now),
          });
          return;
        }
        if (req.method === 'GET') {
          const session = assertRole(['ops', 'admin']);
          if (!session) return;
          const product = url.searchParams.get('product');
          const { rows } = product
            ? await db.query(
              'SELECT id, email, product, source, created_at FROM waitlist WHERE product = $1 ORDER BY created_at DESC LIMIT 500',
              [product],
            )
            : await db.query(
              'SELECT id, email, product, source, created_at FROM waitlist ORDER BY created_at DESC LIMIT 500',
            );
          json(res, 200, rows);
          return;
        }
      }

      if (path === '/carriers' || path.startsWith('/carriers/')) {
        if (req.method === 'GET' && path === '/carriers') {
          const originator = url.searchParams.get('originator');
          try {
            const { rows } = originator
              ? await db.query(
                'SELECT id, originator, name, rc_number, city, trucks, phone, status, created_at, updated_at FROM carriers WHERE originator = $1 ORDER BY name ASC',
                [originator],
              )
              : await db.query(
                'SELECT id, originator, name, rc_number, city, trucks, phone, status, created_at, updated_at FROM carriers ORDER BY name ASC',
              );
            json(res, 200, rows);
          } catch {
            json(res, 200, []);
          }
          return;
        }
        if (req.method === 'POST' && path === '/carriers') {
          const session = assertRole(['originator', 'ops', 'admin']);
          if (!session) return;
          const b = await body(req) as Record<string, unknown>;
          const name = String(b.name ?? '').trim();
          const originator = String(b.originator ?? session.wallet).trim();
          if (!name) { json(res, 400, { error: 'Carrier name is required' }); return; }
          if (!session.roles.includes('ops') && !session.roles.includes('admin') && originator !== session.wallet) {
            json(res, 403, { error: 'Cannot add carriers for another originator wallet' }); return;
          }
          const now = Date.now();
          const { rows } = await db.query(
            `INSERT INTO carriers (originator, name, rc_number, city, trucks, phone, status, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
             ON CONFLICT (originator, name) DO UPDATE SET
               rc_number = EXCLUDED.rc_number,
               city = EXCLUDED.city,
               trucks = EXCLUDED.trucks,
               phone = EXCLUDED.phone,
               status = EXCLUDED.status,
               updated_at = EXCLUDED.updated_at
             RETURNING id, originator, name, rc_number, city, trucks, phone, status, created_at, updated_at`,
            [
              originator,
              name,
              String(b.rc_number ?? b.rc ?? '').trim(),
              String(b.city ?? '').trim(),
              Math.max(0, Number(b.trucks ?? 0) || 0),
              String(b.phone ?? '').trim(),
              String(b.status ?? 'active').trim() || 'active',
              now,
            ],
          );
          json(res, 201, rows[0]);
          return;
        }
        if ((req.method === 'PATCH' || req.method === 'DELETE') && path.startsWith('/carriers/')) {
          const session = assertRole(['originator', 'ops', 'admin']);
          if (!session) return;
          const id = Number(path.slice('/carriers/'.length));
          if (!Number.isFinite(id)) { json(res, 400, { error: 'Invalid carrier id' }); return; }
          const existing = await db.query('SELECT originator FROM carriers WHERE id = $1', [id]);
          if (!existing.rows.length) { json(res, 404, { error: 'Carrier not found' }); return; }
          const owner = String((existing.rows[0] as { originator: string }).originator);
          if (!session.roles.includes('ops') && !session.roles.includes('admin') && owner !== session.wallet) {
            json(res, 403, { error: 'Not authorized to modify this carrier' }); return;
          }
          if (req.method === 'DELETE') {
            await db.query('DELETE FROM carriers WHERE id = $1', [id]);
            json(res, 200, { ok: true });
            return;
          }
          const b = await body(req) as Record<string, unknown>;
          const { rows } = await db.query(
            `UPDATE carriers SET
               name = COALESCE(NULLIF($2, ''), name),
               rc_number = COALESCE($3, rc_number),
               city = COALESCE($4, city),
               trucks = COALESCE($5, trucks),
               phone = COALESCE($6, phone),
               status = COALESCE(NULLIF($7, ''), status),
               updated_at = $8
             WHERE id = $1
             RETURNING id, originator, name, rc_number, city, trucks, phone, status, created_at, updated_at`,
            [
              id,
              b.name !== undefined ? String(b.name).trim() : '',
              b.rc_number !== undefined ? String(b.rc_number).trim() : null,
              b.city !== undefined ? String(b.city).trim() : null,
              b.trucks !== undefined ? Math.max(0, Number(b.trucks) || 0) : null,
              b.phone !== undefined ? String(b.phone).trim() : null,
              b.status !== undefined ? String(b.status).trim() : '',
              Date.now(),
            ],
          );
          json(res, 200, rows[0]);
          return;
        }
      }

      if (path.startsWith('/notifications/')) {
        const wallet = decodeURIComponent(path.slice('/notifications/'.length));
        if (!wallet) { json(res, 400, { error: 'wallet required' }); return; }
        if (req.method === 'GET') {
          try {
            const { rows } = await db.query('SELECT wallet, email, prefs_json, updated_at FROM notification_prefs WHERE wallet = $1', [wallet]);
            const row = rows[0] as { wallet: string; email: string; prefs_json: Record<string, boolean>; updated_at: string } | undefined;
            json(res, 200, {
              wallet,
              email: row?.email ?? '',
              prefs: {
                roundClose: row?.prefs_json?.roundClose ?? true,
                payouts: row?.prefs_json?.payouts ?? true,
                lateNotices: row?.prefs_json?.lateNotices ?? true,
                monthlySummary: row?.prefs_json?.monthlySummary ?? false,
              },
              updatedAt: row?.updated_at ? Number(row.updated_at) : 0,
            });
          } catch {
            json(res, 200, {
              wallet,
              email: '',
              prefs: { roundClose: true, payouts: true, lateNotices: true, monthlySummary: false },
              updatedAt: 0,
            });
          }
          return;
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          if (!assertRole(['ops', 'admin'], wallet)) return;
          const b = await body(req) as Record<string, unknown>;
          const email = String(b.email ?? '').trim().slice(0, 200);
          const prefs = (b.prefs && typeof b.prefs === 'object') ? b.prefs as Record<string, unknown> : {};
          const normalized = {
            roundClose: Boolean(prefs.roundClose),
            payouts: Boolean(prefs.payouts),
            lateNotices: Boolean(prefs.lateNotices),
            monthlySummary: Boolean(prefs.monthlySummary),
          };
          const now = Date.now();
          await db.query(
            `INSERT INTO notification_prefs (wallet, email, prefs_json, updated_at)
             VALUES ($1, $2, $3::jsonb, $4)
             ON CONFLICT (wallet) DO UPDATE SET
               email = EXCLUDED.email,
               prefs_json = EXCLUDED.prefs_json,
               updated_at = EXCLUDED.updated_at`,
            [wallet, email, JSON.stringify(normalized), now],
          );
          json(res, 200, { wallet, email, prefs: normalized, updatedAt: now });
          return;
        }
      }

      if (req.method === 'GET' && path === '/fx-rate') {
        try {
          json(res, 200, await currentFxRate(url.searchParams.has('refresh')));
        } catch (error) {
          json(res, 502, { error: String(error) });
        }
        return;
      }

      async function activePoolAddresses(): Promise<string[]> {
        const list = [
          process.env.POOL_1_ADDRESS ?? '',
          process.env.POOL_2_ADDRESS ?? '',
          ...(process.env.ORIGINATOR_POOLS ?? '').split(',').map((s) => s.trim()),
        ].filter((a) => /^C[A-Z2-7]{55}$/.test(a));
        try {
          const { rows } = await db.query('SELECT pool FROM pool_originators');
          for (const row of rows) {
            const addr = String(row.pool ?? '').trim();
            if (/^C[A-Z2-7]{55}$/.test(addr)) list.push(addr);
          }
        } catch { /* table may not exist in older local test DBs */ }
        return [...new Set(list)];
      }

      if (req.method === 'GET' && path === '/pools') {
        const originator = url.searchParams.get('originator');
        const includeAll = url.searchParams.get('all') === '1';
        if (originator) {
          const { rows } = await db.query(
            `SELECT p.* FROM pools p
               JOIN pool_originators o ON o.pool = p.address
              WHERE o.originator = $1 ORDER BY p.created_at`,
            [originator],
          );
          json(res, 200, rows);
          return;
        }
        const activePools = includeAll ? [] : await activePoolAddresses();
        const { rows } = activePools.length > 0
          ? await db.query('SELECT * FROM pools WHERE address = ANY($1) ORDER BY created_at', [activePools])
          : await db.query('SELECT * FROM pools ORDER BY created_at');
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path.startsWith('/pools/')) {
        const address = decodeURIComponent(path.slice('/pools/'.length));
        const { rows } = await db.query('SELECT * FROM pools WHERE address = $1', [address]);
        if (!rows.length) { json(res, 404, { error: 'pool not found' }); return; }
        json(res, 200, rows[0]);
        return;
      }

      // Live pool configuration for the admin set_params editor.
      if (req.method === 'GET' && path === '/pool-config') {
        const pool = String(url.searchParams.get('pool') ?? '');
        if (!pool) { json(res, 400, { error: 'pool is required' }); return; }
        try {
          json(res, 200, await readPoolConfig(pool));
        } catch (error) {
          json(res, 502, { error: String(error) });
        }
        return;
      }

      // Whether the connected wallet is allowlisted on this pool. The contract
      // stores this in persistent data but has no public view method, so read
      // the ledger entry directly. Missing means not allowlisted.
      if (req.method === 'GET' && path === '/whitelist') {
        const pool = String(url.searchParams.get('pool') ?? '');
        const wallet = String(url.searchParams.get('wallet') ?? '');
        if (!pool || !wallet) { json(res, 400, { error: 'pool and wallet are required' }); return; }
        try {
          const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Allowlist'), new Address(wallet).toScVal()]);
          const entry = await stellar.getContractData(pool, key);
          const allowed = Boolean(scValToNative((entry.val as any).contractData.val));
          json(res, 200, { pool, wallet, allowed });
        } catch {
          json(res, 200, { pool, wallet, allowed: false });
        }
        return;
      }

      // Epoch timing. close_epoch is triggered by ops, not by a timer, so the
      // "next" date is an estimate from the pool's cycle length and the last
      // close. The estimate is labelled as such in the UI.
      if (req.method === 'GET' && path === '/epoch-status') {
        const pool = String(url.searchParams.get('pool') ?? '');
        if (!pool) { json(res, 400, { error: 'pool is required' }); return; }
        try {
          const [cfg, epochRows, latest] = await Promise.all([
            readPoolConfig(pool),
            db.query('SELECT epoch, day FROM epochs WHERE pool = $1 ORDER BY epoch DESC LIMIT 1', [pool]),
            stellar.getLatestLedger(),
          ]);
          const cycleDays = Number(cfg.cycle_days ?? 30);
          const chainLedger = Number(latest.sequence);
          const lastEpochLedger = Number(epochRows.rows[0]?.day ?? 0);
          let lastCloseMs = 0;
          if (lastEpochLedger) {
            try {
              const events = await stellar.getEvents({
                startLedger: lastEpochLedger,
                limit: 20,
                filters: [{ type: 'contract', contractIds: [pool] }],
              });
              const closeEvent = (events.events ?? []).find(
                (event: any) => event.ledger === lastEpochLedger
                  && event.topic?.[0]
                  && String(scValToNative(event.topic[0])).toLowerCase() === 'epoch_closed',
              );
              if (closeEvent) lastCloseMs = Date.parse(String(closeEvent.ledgerClosedAt));
            } catch { /* fall back to ledger-time estimate below */ }
            if (!lastCloseMs) {
              lastCloseMs = Number(latest.closeTime) * 1000 - (chainLedger - lastEpochLedger) * 5_000;
            }
          }
          const estimatedNextMs = lastCloseMs ? lastCloseMs + cycleDays * 86_400_000 : 0;
          json(res, 200, {
            pool,
            epoch: epochRows.rows[0]?.epoch ?? null,
            lastEpochLedger,
            cycleDays,
            chainLedger,
            lastCloseAt: lastCloseMs ? new Date(lastCloseMs).toISOString() : null,
            estimatedNextAt: estimatedNextMs ? new Date(estimatedNextMs).toISOString() : null,
            note: 'Ops closes epochs manually; the next date is an estimate based on the pool cycle.',
          });
        } catch (error) {
          json(res, 502, { error: String(error) });
        }
        return;
      }

      if (req.method === 'GET' && path === '/invoices') {
        const originator = url.searchParams.get('originator');
        const pool = url.searchParams.get('pool');
        const includeAll = url.searchParams.get('all') === '1';
        const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 1000) || 1000, 1), 5000);
        const offset = Math.max(Number(url.searchParams.get('offset') ?? 0) || 0, 0);
        const conditions: string[] = [];
        const params: unknown[] = [];
        if (originator) {
          params.push(originator);
          conditions.push(`originator = $${params.length}`);
        }
        if (pool) {
          params.push(pool);
          conditions.push(`pool = $${params.length}`);
        } else if (!includeAll) {
          const activePools = await activePoolAddresses();
          if (activePools.length > 0) {
            params.push(activePools);
            conditions.push(`pool = ANY($${params.length})`);
          }
        }
        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        params.push(limit, offset);
        const { rows } = await db.query(
          `SELECT * FROM invoices ${where} ORDER BY id LIMIT $${params.length - 1} OFFSET $${params.length}`,
          params,
        );
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path === '/epochs') {
        const pool = url.searchParams.get('pool');
        const { rows } = pool
          ? await db.query('SELECT * FROM epochs WHERE pool = $1 ORDER BY epoch DESC LIMIT 50', [pool])
          : await db.query('SELECT * FROM epochs ORDER BY pool, epoch DESC LIMIT 50');
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path.startsWith('/stats/')) {
        const originator = decodeURIComponent(path.slice('/stats/'.length));
        const pool = url.searchParams.get('pool');
        const includeAll = url.searchParams.get('all') === '1';
        const activePools = !pool && !includeAll ? await activePoolAddresses() : [];
        const poolClause = pool
          ? 'AND pool = $2'
          : activePools.length > 0
            ? 'AND pool = ANY($2)'
            : '';
        const params: unknown[] = pool
          ? [originator, pool]
          : activePools.length > 0
            ? [originator, activePools]
            : [originator];
        const { rows } = await db.query(
          `SELECT COUNT(*) FILTER (WHERE status IN ('Funded', 'Repaid', 'Late', 'Defaulted')) AS funded,
                  COUNT(*) FILTER (WHERE status = 'Repaid') AS repaid,
                  COUNT(*) FILTER (WHERE status = 'Late') AS late,
                  COUNT(*) FILTER (WHERE status = 'Defaulted') AS defaulted,
                  COALESCE(SUM(advance) FILTER (WHERE status IN ('Funded', 'Repaid', 'Late', 'Defaulted')), 0) AS funded_amount
             FROM invoices WHERE originator = $1 ${poolClause}`,
          params,
        );
        json(res, 200, rows[0]);
        return;
      }

      // List KYC-passed wallets for the ops whitelist queue. Test rows with
      // placeholder addresses are filtered out.
      if (req.method === 'GET' && path === '/kyc') {
        const { rows } = await db.query(
          `SELECT wallet, status, updated_at::text
             FROM kyc_records
            WHERE status = 'passed' AND wallet ~ '^G[A-Z2-7]{55}$'
            ORDER BY updated_at DESC`,
        );
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path.startsWith('/kyc/')) {
        const wallet = decodeURIComponent(path.slice('/kyc/'.length));
        const { rows } = await db.query('SELECT * FROM kyc_records WHERE wallet = $1', [wallet]);
        json(res, rows.length ? 200 : 404, rows[0] ?? { error: 'no KYC record' });
        return;
      }

      if (req.method === 'GET' && path === '/positions') {
        const pool = String(url.searchParams.get('pool') ?? '');
        const wallet = String(url.searchParams.get('wallet') ?? '');
        if (!pool || !wallet) { json(res, 400, { error: 'pool and wallet are required' }); return; }
        const { rows } = await db.query(
          'SELECT tranche, shares::text AS shares FROM positions WHERE pool = $1 AND wallet = $2 ORDER BY tranche',
          [pool, wallet],
        );
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path === '/vaults') {
        const pool = String(url.searchParams.get('pool') ?? '');
        if (!pool) { json(res, 400, { error: 'pool is required' }); return; }
        const { rows } = await db.query(
          'SELECT address, tranche FROM vaults WHERE pool = $1 ORDER BY tranche', [pool],
        );
        const vaults = [];
        for (const row of rows) {
          const meta = await vaultMeta(String(row.address));
          vaults.push({ address: String(row.address), tranche: String(row.tranche), ...meta });
        }
        json(res, 200, vaults);
        return;
      }

      if (req.method === 'GET' && path === '/requests') {
        const pool = String(url.searchParams.get('pool') ?? '');
        const wallet = String(url.searchParams.get('wallet') ?? '');
        if (!pool) { json(res, 400, { error: 'pool is required' }); return; }
        const { rows } = wallet
          ? await db.query(
            `SELECT id::text, tranche, kind, amount::text AS amount, filled::text AS filled, status, day
               FROM requests WHERE pool = $1 AND wallet = $2 ORDER BY id DESC LIMIT 50`,
            [pool, wallet],
          )
          : await db.query(
            `SELECT id::text, tranche, kind, amount::text AS amount, filled::text AS filled, status, day
               FROM requests WHERE pool = $1 ORDER BY id DESC LIMIT 50`,
            [pool],
          );
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path === '/balance') {
        const wallet = String(url.searchParams.get('wallet') ?? '');
        const asset = String(url.searchParams.get('asset') ?? options.poolAssetAddress ?? '');
        if (!wallet || !asset) { json(res, 400, { error: 'wallet and asset are required' }); return; }
        try {
          const source = options.opsAddress || options.originatorAddress || asset;
          const account = await stellar.getAccount(source);
          const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
            fee: '100', networkPassphrase: passphrase,
          })
            .addOperation(new Contract(asset).call('balance', nativeToScVal(wallet, { type: 'address' })))
            .setTimeout(30)
            .build();
          const simulation = await stellar.simulateTransaction(tx) as any;
          if (rpc.Api.isSimulationError(simulation)) throw new Error(String(simulation.error));
          json(res, 200, { wallet, asset, balance: scValToNative(simulation.result.retval).toString() });
        } catch (error) {
          json(res, 502, { error: String(error) });
        }
        return;
      }

      if ((path === '/faucet/fund' || path === '/faucet/mint') && req.method === 'POST') {
        if (!options.faucetUrl || !options.faucetSecret) {
          json(res, 503, { error: 'faucet is not configured' }); return;
        }
        try {
          const b = await body(req) as Record<string, unknown>;
          const faucetPath = path.startsWith('/faucet/') ? path.slice('/faucet'.length) : path;
          const response = await fetch(`${options.faucetUrl}${faucetPath}`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-faucet-secret': options.faucetSecret,
            },
            body: JSON.stringify({
              wallet: String(b.wallet ?? ''),
              ...(b.asset ? { asset: String(b.asset) } : {}),
            }),
          });
          const payload = await response.json();
          json(res, response.status, payload);
        } catch (error) {
          json(res, 502, { error: String(error) });
        }
        return;
      }

      // The pool contract does not emit an event for cancel_request, so mark
      // the indexed row after the signed cancel transaction succeeds.
      if (req.method === 'POST' && path === '/requests/cancel') {
        const b = await body(req) as Record<string, unknown>;
        const id = String(b.id ?? '');
        const requestPool = String(b.pool ?? '');
        const wallet = String(b.wallet ?? '');
        if (!id || !requestPool || !wallet) { json(res, 400, { error: 'id, pool and wallet are required' }); return; }
        const session = assertRole(['ops', 'admin'], wallet);
        if (!session) return;
        const { rows } = await db.query(
          `UPDATE requests SET status = 'cancelled'
            WHERE id = $1 AND pool = $2 AND wallet = $3 AND status = 'pending'
            RETURNING id`,
          [id, requestPool, wallet],
        );
        json(res, 200, { ok: true, updated: rows.length > 0 });
        return;
      }

      if (req.method === 'POST' && path === '/kyc/start') {
        const b = await body(req) as Record<string, unknown>;
        const wallet = String(b.wallet ?? '').trim();
        const accountType = String(b.accountType ?? 'individual') === 'company' ? 'company' : 'individual';
        const templateId = accountType === 'company'
          ? (options.personaKybTemplateId || options.personaTemplateId)
          : options.personaTemplateId;
        if (!/^G[A-Z2-7]{55}$/.test(wallet)) { json(res, 400, { error: 'valid Stellar wallet address is required' }); return; }
        const session = assertRole(['ops', 'admin'], wallet);
        if (!session) return;
        const existingKyc = await db.query('SELECT status, provider_ref FROM kyc_records WHERE wallet = $1', [wallet]);
        if (existingKyc.rows[0]?.status === 'passed') {
          json(res, 200, { wallet, status: 'passed', providerRef: existingKyc.rows[0].provider_ref ?? null, alreadyPassed: true });
          return;
        }
        if (!options.personaApiKey || !templateId) {
          json(res, 503, { error: 'KYC provider is not configured' });
          return;
        }
        try {
          const response = await fetch('https://api.withpersona.com/api/v1/inquiries', {
            method: 'POST',
            headers: {
              authorization: `Bearer ${options.personaApiKey}`,
              'content-type': 'application/json',
              'Persona-Version': '2026-09-29',
            },
            body: JSON.stringify({ data: { attributes: {
              'inquiry-template-id': templateId,
              'reference-id': wallet,
              ...(b.companyName ? { note: `Company KYB: ${String(b.companyName).slice(0, 120)}` } : {}),
            } } }),
          });
          const payload = await response.json() as {
            data?: { id?: string; attributes?: { status?: string } };
            errors?: Array<{ detail?: string }>;
          };
          if (!response.ok || !payload.data?.id) {
            throw new Error(payload.errors?.map((e) => e.detail).filter(Boolean).join(', ') ?? `HTTP ${response.status}`);
          }
          await db.query(
            `INSERT INTO kyc_records (wallet, status, provider_ref, updated_at)
             VALUES ($1, 'pending', $2, $3)
             ON CONFLICT (wallet) DO UPDATE SET status = 'pending',
               provider_ref = EXCLUDED.provider_ref, updated_at = EXCLUDED.updated_at
             WHERE kyc_records.status <> 'passed'`,
            [wallet, payload.data.id, Date.now()],
          );
          json(res, 201, {
            wallet,
            providerRef: payload.data.id,
            url: `https://inquiry.withpersona.com/verify?inquiry-id=${encodeURIComponent(payload.data.id)}`,
          });
        } catch (error) {
          json(res, 502, { error: `Unable to start identity verification. ${errorMessage(error)}` });
        }
        return;
      }

      if (req.method === 'POST' && path === '/kyc/webhook') {
        const raw = await rawBody(req);
        const signature = String(req.headers['persona-signature'] ?? '');
        if (options.personaWebhookSecret) {
          if (!signature || !validPersonaSignature(signature, raw, options.personaWebhookSecret)) {
            json(res, 401, { error: 'invalid Persona signature' });
            return;
          }
        } else if (signature) {
          json(res, 401, { error: 'Persona signature not configured' });
          return;
        } else if (options.webhookSecret && req.headers['x-webhook-secret'] !== options.webhookSecret) {
          json(res, 401, { error: 'invalid webhook secret' });
          return;
        }
        const parsed = raw ? JSON.parse(raw) : {};
        const isPersonaPayload = Boolean(signature) || (parsed as { data?: { type?: string } })?.data?.type === 'event';
        const result = isPersonaPayload ? normalizePersonaWebhook(parsed) : normalizeKycWebhook(parsed);
        if (!result) { json(res, 200, { ok: true, ignored: true }); return; }
        await db.query(
          `INSERT INTO kyc_records (wallet, status, provider_ref, updated_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (wallet) DO UPDATE SET
             status = CASE
               WHEN kyc_records.status = 'passed' AND EXCLUDED.status = 'pending' THEN kyc_records.status
               ELSE EXCLUDED.status
             END,
             provider_ref = COALESCE(EXCLUDED.provider_ref, kyc_records.provider_ref),
             updated_at = EXCLUDED.updated_at`,
          [result.wallet, result.status, result.providerRef ?? null, Date.now()],
        );
        json(res, 200, { ok: true, wallet: result.wallet, status: result.status });
        return;
      }

      if (req.method === 'GET' && path === '/documents') {
        const invoiceIdRaw = url.searchParams.get('invoiceId');
        const docHash = url.searchParams.get('docHash');
        const conditions: string[] = [];
        const params: unknown[] = [];
        if (invoiceIdRaw && /^\d+$/.test(invoiceIdRaw)) {
          params.push(Number(invoiceIdRaw));
          conditions.push(`invoice_id = $${params.length}`);
        }
        if (docHash) {
          params.push(docHash);
          conditions.push(`sha256 = $${params.length}`);
        }
        const where = conditions.length ? `WHERE ${conditions.join(' OR ')}` : '';
        const { rows } = await db.query(
          `SELECT id, invoice_id, doc_type, filename, object_key, sha256, mime, size_bytes,
                  uploaded_by, created_at, (content_bytes IS NOT NULL) AS has_content
           FROM documents ${where} ORDER BY created_at DESC LIMIT 50`,
          params,
        );
        json(res, 200, rows);
        return;
      }

      if (req.method === 'GET' && path.startsWith('/documents/')) {
        const idRaw = path.slice('/documents/'.length);
        if (!/^\d+$/.test(idRaw)) { json(res, 400, { error: 'invalid document id' }); return; }
        const { rows } = await db.query(
          `SELECT id, object_key, filename, mime, content_bytes FROM documents WHERE id = $1`,
          [Number(idRaw)],
        );
        if (!rows.length) { json(res, 404, { error: 'document not found' }); return; }
        const doc = rows[0] as {
          id: string;
          object_key: string;
          filename?: string | null;
          mime: string;
          content_bytes?: Buffer | Uint8Array | null;
        };
        let bytes: Uint8Array | null = null;
        if (options.r2Bucket && doc.object_key) {
          const obj = await options.r2Bucket.get(doc.object_key);
          if (obj) bytes = new Uint8Array(await obj.arrayBuffer());
        }
        if (!bytes && doc.content_bytes) {
          bytes = doc.content_bytes instanceof Uint8Array
            ? doc.content_bytes
            : Buffer.from(doc.content_bytes as any);
        }
        if (!bytes || !bytes.length) {
          json(res, 404, { error: 'document file bytes are not stored for this legacy record' });
          return;
        }
        binary(res, 200, bytes, doc.mime, doc.filename || doc.object_key.split('/').pop() || `document-${doc.id}`);
        return;
      }

      if (req.method === 'PATCH' && path === '/documents/link') {
        const b = await body(req) as Record<string, unknown>;
        const invoiceId = Number(b.invoiceId ?? 0);
        const docIds = Array.isArray(b.documentIds) ? b.documentIds.map(Number).filter(Number.isFinite) : [];
        const docHash = String(b.docHash ?? '').trim();
        if (!Number.isFinite(invoiceId) || invoiceId <= 0) {
          json(res, 400, { error: 'valid invoiceId required' }); return;
        }
        const found = await db.query('SELECT 1 FROM invoices WHERE id = $1', [invoiceId]);
        if (!found.rows.length) { json(res, 404, { error: 'invoice not found' }); return; }
        let linked = 0;
        if (docIds.length) {
          const r = await db.query(
            'UPDATE documents SET invoice_id = $1 WHERE id = ANY($2::bigint[]) RETURNING id',
            [invoiceId, docIds],
          );
          linked += r.rows.length;
        }
        if (docHash) {
          const r = await db.query(
            'UPDATE documents SET invoice_id = $1 WHERE sha256 = $2 AND invoice_id IS NULL RETURNING id',
            [invoiceId, docHash],
          );
          linked += r.rows.length;
        }
        json(res, 200, { ok: true, invoiceId, linked });
        return;
      }

      if (req.method === 'POST' && path === '/documents') {
        const b = await body(req, 8 * 1024 * 1024) as Record<string, unknown>;
        let sha256 = String(b.sha256 ?? '');
        let objectKey = String(b.objectKey ?? '');
        const fileName = String(b.fileName ?? b.filename ?? '').trim();
        const docType = String(b.docType ?? b.doc_type ?? '').trim() || null;
        const mime = String(b.mime ?? 'application/octet-stream');
        let storedBytes: Buffer | null = null;

        // Finished-product path: the client uploads file bytes; the server fingerprints and stores them.
        if (b.contentBase64) {
          const bytes = Buffer.from(String(b.contentBase64), 'base64');
          if (!bytes.length) { json(res, 400, { error: 'empty document' }); return; }
          if (bytes.length > 5 * 1024 * 1024) { json(res, 413, { error: 'document exceeds 5 MB limit' }); return; }
          sha256 = createHash('sha256').update(bytes).digest('hex');
          objectKey = fileName || `invoices/${b.invoiceId ?? 'draft'}`;
          storedBytes = bytes;
        }

        if (!/^[a-f0-9]{64}$/.test(sha256)) { json(res, 400, { error: 'invalid sha256' }); return; }

        // A draft document may be uploaded before the invoice exists onchain.
        let invoiceId: number | null = b.invoiceId ? Number(b.invoiceId) : null;
        if (invoiceId !== null && Number.isFinite(invoiceId)) {
          const found = await db.query('SELECT 1 FROM invoices WHERE id = $1', [invoiceId]);
          if (!found.rows.length) invoiceId = null;
        } else {
          invoiceId = null;
        }

        let r2Stored = false;
        if (storedBytes && options.r2Bucket) {
          const r2Key = `docs/${sha256}/${(fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          await options.r2Bucket.put(r2Key, storedBytes, { httpMetadata: { contentType: mime } });
          objectKey = r2Key;
          r2Stored = true;
        }

        const { rows } = await db.query(
          `INSERT INTO documents (invoice_id, object_key, sha256, mime, uploaded_by, created_at, doc_type, filename, size_bytes, content_bytes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
          [
            invoiceId,
            objectKey,
            sha256,
            mime,
            String(b.uploadedBy ?? 'originator'),
            Date.now(),
            docType,
            fileName || objectKey,
            storedBytes ? storedBytes.length : null,
            r2Stored ? null : storedBytes,
          ],
        );
        json(res, 201, {
          id: rows[0].id,
          sha256,
          objectKey,
          docType,
          fileName: fileName || objectKey,
          mime,
          sizeBytes: storedBytes ? storedBytes.length : 0,
          hasContent: Boolean(storedBytes),
          linked: invoiceId !== null,
        });
        return;
      }

      if (req.method === 'POST' && path === '/tx/build') {
        const b = await body(req) as Record<string, unknown>;
        const source = String(b.source ?? '');
        const contract = String(b.contract ?? '');
        const method = String(b.method ?? '');
        if (!source || !contract || !method) { json(res, 400, { error: 'source, contract and method are required' }); return; }
        const rawArgs = Array.isArray(b.args) ? b.args : [];
        if (method === 'register' && rawArgs.length >= 5) {
          const referenceArg = rawArgs[4] as { type?: string; value?: unknown };
          const reference = String(referenceArg?.value ?? '').trim().toUpperCase();
          if (!/^[A-Z0-9-]{4,40}$/.test(reference)) {
            json(res, 400, { error: 'Invoice reference must be 4-40 letters, numbers or hyphens' });
            return;
          }
          (referenceArg as { value: unknown }).value = reference;
        }
        const account = await stellar.getAccount(source);
        const args = rawArgs.map(toScVal);
        let tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
          fee: '100',
          networkPassphrase: passphrase,
        })
          .addOperation(new Contract(contract).call(method, ...(args as any[])))
          .setTimeout(60)
          .build();

        // Soroban calls need simulation to populate auth entries and resource fees.
        const simulation = await stellar.simulateTransaction(tx) as any;
        if (rpc.Api.isSimulationError(simulation)) {
          json(res, 400, { error: String(simulation.error ?? 'simulation failed'), result: (simulation as any).result });
          return;
        }
        tx = rpc.assembleTransaction(tx, simulation).build();
        json(res, 200, { xdr: tx.toXDR(), networkPassphrase: passphrase });
        return;
      }

      if (req.method === 'POST' && path === '/tx/combine') {
        const b = await body(req) as Record<string, unknown>;
        const signed = Array.isArray(b.signedXdrs) ? b.signedXdrs.map(String) : [];
        if (signed.length < 2) { json(res, 400, { error: 'at least two signed XDRs required' }); return; }
        const transactions = signed.map((xdrText) => TransactionBuilder.fromXDR(xdrText, passphrase) as any);
        // v17 transactions are immutable: rebuild from the first envelope with
        // the deduplicated signatures attached.
        const envelope = transactions[0].toEnvelope() as any;
        const seen = new Set<string>();
        const signatures: any[] = [];
        for (const tx of transactions) {
          for (const sig of tx.signatures ?? []) {
            // SDK v17 wraps these in SignatureHint/Signature objects with a
            // Uint8Array `value`; older SDKs used accessor methods.
            const bytesOf = (v: any): Uint8Array => {
              if (typeof v === 'function') return bytesOf(v());
              if (v && typeof v === 'object' && v.value instanceof Uint8Array) return v.value;
              if (v instanceof Uint8Array) return v;
              return Uint8Array.from(v ?? []);
            };
            const hint = Buffer.from(bytesOf(sig.hint)).toString('hex');
            const value = Buffer.from(bytesOf(sig.signature)).toString('hex');
            const key = `${hint}:${value}`;
            if (seen.has(key)) continue;
            seen.add(key);
            signatures.push(sig);
          }
        }
        if (envelope.v1) envelope.v1.signatures = signatures;
        else envelope.signatures = signatures;
        const combined = new Transaction(envelope, passphrase);
        json(res, 200, { xdr: combined.toXDR() });
        return;
      }

      if (req.method === 'POST' && path === '/tx/submit') {
        const b = await body(req) as Record<string, unknown>;
        const signed = String(b.signedXdr ?? '');
        if (!signed) { json(res, 400, { error: 'signedXdr required' }); return; }
        const tx = TransactionBuilder.fromXDR(signed, passphrase);
        const result = await stellar.sendTransaction(tx as any);
        const hash = String(result.hash ?? '');
        let status = String(result.status ?? 'PENDING');
        let txLedger = Number((result as any)?.ledger ?? 0) || 0;

        if (status === 'PENDING' && hash) {
          for (let attempt = 0; attempt < 15; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            const confirmed = await stellar.getTransaction(hash) as any;
            status = String(confirmed?.status ?? 'NOT_FOUND');
            txLedger = Number(confirmed?.ledger ?? 0) || txLedger;
            if (status === 'SUCCESS' || status === 'FAILED') break;
          }
        }

        if (status === 'FAILED' || status === 'ERROR') {
          console.error('tx submit failed', { status, hash, source: String(req.headers['x-source'] ?? '') });
          json(res, 400, { error: 'transaction failed onchain', status, hash });
          return;
        }
        const indexed = status === 'SUCCESS' ? await triggerIngest(txLedger) : false;
        json(res, 202, { status, hash, indexed });
        return;
      }

      json(res, 404, { error: 'not found' });
    } catch (error) {
      json(res, 500, { error: String(error) });
    }
  };
}

export function createApi(db: Queryable, options: ApiOptions) {
  return httpServer(createApiHandler(db, options));
}
