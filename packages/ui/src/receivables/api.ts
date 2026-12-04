export const DEFAULT_LIVE_API_URL = 'https://api.audacitydao.com';

export function getReceivablesApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (configured && configured.trim() && configured !== 'http://localhost:3001') {
    return configured.replace(/\/$/, '');
  }
  return DEFAULT_LIVE_API_URL;
}

export interface ApiConfig {
  networkPassphrase?: string;
  rpcUrl?: string;
  registry?: string;
  factory?: string;
  pools?: string[];
  originatorPools?: string[];
  originatorPoolsByAddress?: Record<string, string[]>;
  defaultPool?: string;
  admin?: string;
  ops?: string;
  keeper?: string;
  originator?: string;
  poolAsset?: string;
  secondTestAsset?: string;
  assetLabels?: Record<string, string>;
  poolRules?: { minTenorDays?: number; maxTenorDays?: number };
}

export interface ApiPoolRow {
  address: string;
  config_json?: Record<string, unknown>;
  asset: string;
  originator: string;
  created_at?: string | number;
}

export interface ApiPoolConfig {
  id?: string;
  asset?: string;
  originator?: string;
  payout_address?: string;
  servicer_address?: string;
  protocol_address?: string;
  advance_rate_bps?: string | number;
  discount_rate_bps?: string | number;
  servicing_fee_bps?: string | number;
  protocol_fee_bps?: string | number;
  senior_target_rate_bps?: string | number;
  min_junior_ratio_bps?: string | number;
  concentration_cap_bps?: string | number;
  deposit_cap_per_wallet?: string | number;
  cycle_days?: number;
  min_tenor_days?: number;
  max_tenor_days?: number;
  late_after_days?: number;
  default_after_days?: number;
  late_grace_days?: number;
  default_days?: number;
  paused?: boolean;
  approved_shippers?: string[];
}

const FUNDED_STATUSES = new Set(['Funded', 'Repaid', 'Late', 'Defaulted']);

/** True for invoices that have actually been funded from the pool (excludes Registered, Verified, Rejected). */
export function isFundedStatus(status: string | undefined | null): boolean {
  return Boolean(status && FUNDED_STATUSES.has(status));
}

export interface ApiEpoch {
  pool?: string;
  epoch: string | number;
  day?: string | number;
  cash?: string | number;
  pool_value: string | number;
  senior_value: string | number;
  junior_value: string | number;
  senior_price: string | number;
  junior_price: string | number;
}

export interface ApiInvoice {
  id: string | number;
  pool: string;
  originator: string;
  seller_ref: string;
  shipper_id: string;
  invoice_number: string;
  face_value_local: string | number;
  fx_rate: string | number;
  face_value: string | number;
  issue_date: string | number;
  due_date: string | number;
  doc_hash: string;
  status: string;
  advance: string | number;
  repaid: string | number;
  updated_at?: string | number;
  // Migration 010 columns (populated when indexer with 010 is deployed/running)
  funded_at?: string | number | null;
  repaid_at?: string | number | null;
}

export interface ApiPosition {
  tranche: string;
  shares: string;
}

export interface ApiRequest {
  id: string;
  pool?: string;
  wallet?: string;
  tranche: string;
  kind: string;
  amount: string;
  filled: string;
  status: string;
  day: string | number;
}

export interface ApiVault {
  address: string;
  tranche: string;
  symbol?: string;
  name?: string;
  decimals?: number;
}

export interface ApiStats {
  funded: string | number;
  repaid: string | number;
  late: string | number;
  defaulted: string | number;
  funded_amount: string | number;
}

export interface ApiKycRecord {
  wallet: string;
  status: string;
  provider_ref?: string;
  updated_at?: string | number;
}

export interface ApiFxRate {
  rate: number;
  source?: string;
  fetchedAt?: string;
}

export interface ApiHealth {
  status?: string;
  chain?: string;
  indexerLedger?: number;
  chainLedger?: number;
  lag?: number;
}

export interface ApiEpochStatus {
  pool?: string;
  epoch?: string | number | null;
  lastEpochLedger?: number;
  cycleDays?: number;
  chainLedger?: number;
  lastCloseAt?: string | null;
  estimatedNextAt?: string | null;
  note?: string;
}

export interface PoolSummary {
  address: string;
  id: string;
  name: string;
  asset: string;
  originator: string;
  value: number;
  seniorPrice: number;
  juniorPrice: number;
  seniorValue: number;
  juniorValue: number;
  cash: number;
  cycleDays: number;
  paused: boolean;
  config: ApiPoolConfig;
  epochs: ApiEpoch[];
  lastEpoch: ApiEpoch | null;
}

export const UNIT = 1e7;
export const LEDGERS_PER_DAY = 17_280; // ~5s per Stellar ledger

export function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function fromUnits(v: unknown): number {
  return toNum(v, 0) / UNIT;
}

export function fmtMoney(n: number, digits = 2): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number.isFinite(n) ? n : 0);
}

export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${fmtMoney(n / 1_000_000_000, 2)}B`;
  if (abs >= 1_000_000) return `${fmtMoney(n / 1_000_000, 2)}M`;
  if (abs >= 1_000) return `${Math.round(n / 1_000).toLocaleString('en-US')}K`;
  return fmtMoney(n, 0);
}

export function shortAddr(addr?: string | null): string {
  if (!addr) return 'Not connected';
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 4)}…${addr.slice(-5)}`;
}

export function formatPoolId(id?: string | null, fallbackAddr?: string): string {
  if (!id) return fallbackAddr ? `Pool ${fallbackAddr.slice(0, 6)}` : 'Freight Pool I';
  const roman: Record<string, string> = { i: 'I', ii: 'II', iii: 'III', iv: 'IV', v: 'V' };
  return id
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => {
      const low = part.toLowerCase();
      return roman[low] ?? (part.charAt(0).toUpperCase() + part.slice(1));
    })
    .join(' ');
}

export function formatDateShort(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeShort(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  const datePart = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart}, ${timePart}`;
}

/**
 * Convert a Stellar ledger sequence number into an approximate UTC timestamp (ms)
 * using the current chainLedger from /health (5s/ledger).
 */
export function ledgerToMs(ledger: unknown, chainLedger?: number | null): number | null {
  const l = toNum(ledger, 0);
  if (!l || l < 1000) return null;
  if (!chainLedger || chainLedger <= 0) return null;
  return Date.now() - (chainLedger - l) * 5_000;
}

/**
 * Convert an invoice unix timestamp (seconds or ms) into ms.
 */
export function unixToMs(ts: unknown): number | null {
  const n = toNum(ts, 0);
  if (!n) return null;
  return n > 1e12 ? n : n * 1000;
}

/**
 * Filter invoices within the last `days` window.
 * Prefers migration 010's `funded_at` / `repaid_at` ledger timestamps when present,
 * falling back to `updated_at` ledger or `issue_date` / `due_date` unix timestamps.
 */
export function isInvoiceInWindow(
  inv: ApiInvoice,
  mode: 'funded' | 'repaid',
  days: number | null,
  chainLedger?: number | null,
): boolean {
  if (!days) return true;
  const ledgerWindow = days * LEDGERS_PER_DAY;
  const explicitLedger = mode === 'funded' ? inv.funded_at : inv.repaid_at;
  if (explicitLedger != null && toNum(explicitLedger, 0) > 0 && chainLedger && chainLedger > 0) {
    return chainLedger - toNum(explicitLedger, 0) <= ledgerWindow;
  }
  const updatedLedger = toNum(inv.updated_at, 0);
  if (updatedLedger > 1000 && chainLedger && chainLedger > 0) {
    return chainLedger - updatedLedger <= ledgerWindow;
  }
  const unixMs = unixToMs(mode === 'funded' ? inv.issue_date : inv.due_date) ?? unixToMs(inv.issue_date);
  if (unixMs) {
    return Date.now() - unixMs <= days * 86_400_000;
  }
  return true;
}

export function explorerContractUrl(address: string): string {
  return `https://stellar.expert/explorer/testnet/contract/${encodeURIComponent(address)}`;
}

export function explorerTxUrl(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(hash)}`;
}

export function explorerAccountUrl(address: string): string {
  return `https://stellar.expert/explorer/testnet/account/${encodeURIComponent(address)}`;
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getReceivablesApiUrl();
  const res = await fetch(`${base}${path}`, {
    cache: 'no-store',
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error ?? `API ${path} failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function humanCustomerLabel(shipperId?: string): string {
  if (!shipperId) return 'Customer';
  if (/^SHIP-/i.test(shipperId)) {
    return `Customer ${shipperId.replace(/^SHIP-/i, '')}`;
  }
  return shipperId;
}

export function invoiceStatusMeta(status: string): { label: string; chip: string } {
  switch (status) {
    case 'Registered':
      return { label: 'Being checked', chip: '' };
    case 'Verified':
      return { label: 'Ready to fund', chip: 'brand' };
    case 'Funded':
      return { label: 'Funded', chip: 'brand' };
    case 'Repaid':
      return { label: 'Repaid', chip: 'positive' };
    case 'Late':
      return { label: 'Late', chip: 'warning' };
    case 'Defaulted':
      return { label: 'Not repaid', chip: 'negative' };
    case 'Rejected':
      return { label: 'Rejected', chip: 'negative' };
    default:
      return { label: status || 'Unknown', chip: '' };
  }
}

export interface ApiDocument {
  id: number | string;
  invoice_id: number | string | null;
  doc_type?: string | null;
  filename?: string | null;
  object_key: string;
  sha256: string;
  mime: string;
  size_bytes?: number | string | null;
  uploaded_by: string;
  created_at: number | string;
  has_content?: boolean;
}

export interface ApiCarrier {
  id: number | string;
  originator: string;
  name: string;
  rc_number: string;
  city: string;
  trucks: number;
  phone: string;
  status: string;
  created_at: number | string;
  updated_at: number | string;
}

export interface ApiOpsSettings {
  fxPaused: boolean;
  fxPausedReason?: string;
  updatedBy?: string;
  updatedAt?: number;
}

export interface ApiNotificationPrefs {
  wallet: string;
  email: string;
  prefs: {
    roundClose: boolean;
    payouts: boolean;
    lateNotices: boolean;
    monthlySummary: boolean;
  };
  updatedAt?: number;
}

export interface SignableWallet {
  address: string | null;
  connect: () => Promise<string>;
  signMessage: (message: string, addressOverride?: string) => Promise<string>;
}

const SESSION_KEY_PREFIX = 'audacity-auth-v1:';

export async function ensureWalletSession(
  wallet: SignableWallet,
  forceRefresh = false,
): Promise<{ token: string; wallet: string }> {
  const addr = wallet.address ?? await wallet.connect();
  const storageKey = `${SESSION_KEY_PREFIX}${addr}`;
  if (!forceRefresh && typeof window !== 'undefined') {
    try {
      const cached = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null') as { token?: string; exp?: number } | null;
      if (cached?.token && cached.exp && cached.exp > Date.now() + 60_000) {
        return { token: cached.token, wallet: addr };
      }
    } catch { /* ignore storage errors */ }
  }
  const timestamp = Date.now();
  const message = `audacity-auth:${addr}:${timestamp}`;
  const signature = await wallet.signMessage(message, addr);
  const res = await apiJson<{ token: string; wallet: string; expiresAt: number }>('/auth/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet: addr, timestamp, signature }),
  });
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify({ token: res.token, exp: res.expiresAt }));
    } catch { /* ignore storage errors */ }
  }
  return { token: res.token, wallet: addr };
}

export async function authedApiJson<T>(
  path: string,
  wallet: SignableWallet,
  init?: RequestInit,
): Promise<T> {
  const base = getReceivablesApiUrl();
  for (let attempt = 0; attempt < 2; attempt++) {
    const { token } = await ensureWalletSession(wallet, attempt > 0);
    const headers = new Headers(init?.headers ?? {});
    headers.set('authorization', `Bearer ${token}`);
    if (init?.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    const res = await fetch(`${base}${path}`, {
      cache: 'no-store',
      ...init,
      headers,
    });
    if (res.status === 401 && attempt === 0) continue;
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(body.error ?? `API ${path} failed (${res.status})`);
    }
    return res.json() as Promise<T>;
  }
  throw new Error('Authentication failed');
}

export function documentDownloadUrl(docId: number | string): string {
  return `${getReceivablesApiUrl()}/documents/${encodeURIComponent(String(docId))}`;
}

export interface PrintableReceiptData {
  id: string;
  title: string;
  dateLabel: string;
  poolName: string;
  shareLabel: string;
  amountLabel: string;
  statusLabel: string;
  wallet: string;
  txHash?: string;
  note?: string;
}

export function openPrintableReceipt(r: PrintableReceiptData): void {
  if (typeof window === 'undefined') return;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Audacity Receivables Receipt — ${esc(r.id)}</title>
<style>
  body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; color: #0C0D0F; margin: 0; padding: 48px; background: #fff; }
  .sheet { max-width: 680px; margin: 0 auto; border: 1px solid #E4E7EE; border-radius: 10px; padding: 36px; }
  .top { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #E4E7EE; padding-bottom: 20px; margin-bottom: 24px; }
  .brand { font-weight: 600; font-size: 18px; letter-spacing: -0.02em; }
  .tag { font-size: 12px; color: #5C6578; }
  h1 { margin: 0 0 6px; font-size: 24px; font-weight: 500; }
  .amount { font-size: 32px; font-weight: 600; margin: 16px 0 24px; font-variant-numeric: tabular-nums; }
  .row { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px solid #F0F2F7; font-size: 14px; }
  .row span:first-child { color: #5C6578; }
  .row span:last-child { font-weight: 500; text-align: right; word-break: break-all; }
  .foot { margin-top: 28px; font-size: 12px; color: #7C8598; line-height: 18px; }
  .actions { margin-top: 24px; display: flex; gap: 12px; }
  .btn { background: #0C52FF; color: #fff; border: 0; padding: 10px 18px; border-radius: 999px; font-size: 14px; font-weight: 500; cursor: pointer; }
  @media print { .actions { display: none; } body { padding: 0; } .sheet { border: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div class="brand">Audacity Receivables</div>
      <div class="tag">Transaction receipt · Testnet</div>
    </div>
    <h1>${esc(r.title)}</h1>
    <div class="tag">${esc(r.dateLabel)}</div>
    <div class="amount">${esc(r.amountLabel)}</div>
    <div class="row"><span>Receipt reference</span><span>${esc(r.id)}</span></div>
    <div class="row"><span>Pool</span><span>${esc(r.poolName)}</span></div>
    <div class="row"><span>Share</span><span>${esc(r.shareLabel)}</span></div>
    <div class="row"><span>Status</span><span>${esc(r.statusLabel)}</span></div>
    <div class="row"><span>Wallet</span><span>${esc(r.wallet)}</span></div>
    ${r.txHash ? `<div class="row"><span>Stellar transaction</span><span>${esc(r.txHash)}</span></div>` : ''}
    ${r.note ? `<div class="row"><span>Notes</span><span>${esc(r.note)}</span></div>` : ''}
    <div class="foot">
      Generated from live Stellar Testnet records via api.audacitydao.com. Use your browser’s Print → Save as PDF to archive this receipt.
    </div>
    <div class="actions">
      <button class="btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
  </div>
</body>
</html>`;
  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* ignore */ } }, 250);
}
