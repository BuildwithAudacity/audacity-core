// REST API for apps and ops. It builds unsigned XDR and never holds a signing key.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createServer as httpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {
  Account, Address, Contract, Networks, Transaction, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import type { Queryable } from '@audacity/shared/src/phase2/db.ts';
import { normalizeKycWebhook, normalizePersonaWebhook } from '@audacity/shared/src/phase2/kyc.ts';
import { currentFxRate } from './fx-rate.ts';

export interface ApiOptions {
  rpcUrl: string;
  networkPassphrase: string;
  webhookSecret?: string;
  personaApiKey?: string;
  personaWebhookSecret?: string;
  personaTemplateId?: string;
  opsAddress?: string;
  originatorAddress?: string;
  indexerIngestUrl?: string;
  indexerIngestSecret?: string;
  faucetUrl?: string;
  faucetSecret?: string;
  poolAssetAddress?: string;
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

async function rawBody(req: IncomingMessage): Promise<string> {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (raw.length > 1024 * 1024) throw new Error('body too large');
  return raw;
}

async function body(req: IncomingMessage): Promise<unknown> {
  const raw = await rawBody(req);
  return raw ? JSON.parse(raw) : {};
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
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-webhook-secret, x-source',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(payload));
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
      return 'queued';
    }
    return task;
  }

  /** Read a pool's live config by simulating the contract's view method. */
  async function readPoolConfig(pool: string): Promise<Record<string, unknown>> {
    const source = options.opsAddress || options.originatorAddress || pool;
    const account = await stellar.getAccount(source);
    const tx = new TransactionBuilder(new Account(source, account.sequenceNumber()), {
      fee: '100', networkPassphrase: passphrase,
    })
      .addOperation(new Contract(pool).call('config'))
      .setTimeout(60)
      .build();
    const simulation = await stellar.simulateTransaction(tx) as any;
    if (rpc.Api.isSimulationError(simulation)) throw new Error(String(simulation.error));
    return JSON.parse(JSON.stringify(scValToNative(simulation.result.retval), (_, v) => typeof v === 'bigint' ? v.toString() : v));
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
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'content-type, x-webhook-secret, x-source',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-max-age': '86400',
        });
        res.end();
        return;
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
          const b = await body(req) as Record<string, unknown>;
          await db.query('DELETE FROM pool_originators WHERE pool = $1', [String(b.pool ?? '')]);
          json(res, 200, { ok: true });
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

      if (req.method === 'GET' && path === '/pools') {
        const originator = url.searchParams.get('originator');
        const { rows } = originator
          ? await db.query(
            `SELECT p.* FROM pools p
               JOIN pool_originators o ON o.pool = p.address
              WHERE o.originator = $1 ORDER BY p.created_at`,
            [originator],
          )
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
        const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 1000) || 1000, 1), 5000);
        const offset = Math.max(Number(url.searchParams.get('offset') ?? 0) || 0, 0);
        const { rows } = originator
          ? await db.query('SELECT * FROM invoices WHERE originator = $1 ORDER BY id LIMIT $2 OFFSET $3', [originator, limit, offset])
          : await db.query('SELECT * FROM invoices ORDER BY id LIMIT $1 OFFSET $2', [limit, offset]);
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
        const { rows } = await db.query(
          `SELECT COUNT(*) FILTER (WHERE status <> 'Registered' AND status <> 'Rejected') AS funded,
                  COUNT(*) FILTER (WHERE status = 'Repaid') AS repaid,
                  COUNT(*) FILTER (WHERE status = 'Late') AS late,
                  COUNT(*) FILTER (WHERE status = 'Defaulted') AS defaulted,
                  COALESCE(SUM(advance), 0) AS funded_amount
             FROM invoices WHERE originator = $1`,
          [originator],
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
            body: JSON.stringify({ wallet: String(b.wallet ?? '') }),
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
        const wallet = String(b.wallet ?? '');
        if (!wallet) { json(res, 400, { error: 'wallet is required' }); return; }
        if (!options.personaApiKey || !options.personaTemplateId) {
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
              'inquiry-template-id': options.personaTemplateId,
              'reference-id': wallet,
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
               provider_ref = EXCLUDED.provider_ref, updated_at = EXCLUDED.updated_at`,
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
        const personaResult = normalizePersonaWebhook(parsed);
        const result = personaResult ?? normalizeKycWebhook(parsed);
        if (!result) { json(res, 200, { ok: true, ignored: true }); return; }
        await db.query(
          `INSERT INTO kyc_records (wallet, status, provider_ref, updated_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (wallet) DO UPDATE SET status = EXCLUDED.status,
             provider_ref = EXCLUDED.provider_ref, updated_at = EXCLUDED.updated_at`,
          [result.wallet, result.status, result.providerRef ?? null, Date.now()],
        );
        json(res, 200, { ok: true, wallet: result.wallet, status: result.status });
        return;
      }

      if (req.method === 'POST' && path === '/documents') {
        const b = await body(req) as Record<string, unknown>;
        let sha256 = String(b.sha256 ?? '');
        let objectKey = String(b.objectKey ?? '');

        // Finished-product path: the client uploads file bytes; the server fingerprints them.
        if (b.contentBase64) {
          const bytes = Buffer.from(String(b.contentBase64), 'base64');
          if (!bytes.length) { json(res, 400, { error: 'empty document' }); return; }
          sha256 = createHash('sha256').update(bytes).digest('hex');
          objectKey = String(b.fileName ?? `invoices/${b.invoiceId ?? 'draft'}`);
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

        const { rows } = await db.query(
          `INSERT INTO documents (invoice_id, object_key, sha256, mime, uploaded_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [invoiceId, objectKey, sha256, String(b.mime ?? 'application/octet-stream'),
           String(b.uploadedBy), Date.now()],
        );
        json(res, 201, { id: rows[0].id, sha256, objectKey, linked: invoiceId !== null });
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
