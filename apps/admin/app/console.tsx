'use client';

import { useEffect, useState } from 'react';
import {
  errorMessage, performAction, PoolBadge, PoolSelect, StatusBadge, useWallet,
  type PoolOption, type TxArg,
} from '@audacity/ui';
import { MultisigAdmin } from './multisig.tsx';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Invoice = {
  id: string;
  pool: string;
  invoice_number: string;
  shipper_id: string;
  status: string;
  face_value: string;
  face_value_local: string;
  doc_hash: string;
};

type FxQuote = {
  rate: number;
  source: string;
  fetchedAt: string;
  note: string;
  stale?: boolean;
};

function units(value: unknown): string {
  try {
    const n = Number(BigInt(String(value ?? 0))) / 10_000_000;
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(n);
  } catch { return '0'; }
}

function toUnits(value: string): string | null {
  if (!/^\d+(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const padded = fraction.padEnd(7, '0').slice(0, 7);
  return (BigInt(whole) * 10_000_000n + BigInt(padded)).toString();
}

function NumberCell({ value }: { value: string }) {
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{units(value)}</span>;
}

export function AdminConsole({
  pools,
  invoices,
  registry,
  ops,
  admin,
  network,
  indexerLag,
}: {
  pools: PoolOption[];
  invoices: Invoice[];
  registry: string;
  ops: string;
  admin: string;
  network: string;
  indexerLag: number;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools.find((p) => !p.deprecated)?.address ?? pools[0]?.address ?? '');
  const [rate, setRate] = useState('1500');
  const [quote, setQuote] = useState<FxQuote | null>(null);
  const [customRate, setCustomRate] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rateStatus, setRateStatus] = useState('Loading live rate');
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [wallets, setWallets] = useState('');
  const [repayment, setRepayment] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const response = await fetch(`${API_URL}/fx-rate`, { cache: 'no-store' });
        const result = await response.json() as FxQuote & { error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
        setQuote(result);
        if (!customRate) setRate(String(result.rate));
        const time = result.fetchedAt.slice(11, 16);
        setRateStatus(`${result.stale ? 'Stale rate' : 'Live rate'}: ${result.source}, ${time} UTC.`);
      } catch (error) {
        if (!cancelled) setRateStatus(`Live rate unavailable. ${errorMessage(error)}`);
      }
    }
    void refresh();
    const timer = paused ? undefined : setInterval(() => { void refresh(); }, 60_000);
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [paused, customRate]);

  const wrongWallet = Boolean(wallet.address && ops && wallet.address !== ops);
  const selected = invoices.find((i) => String(i.id) === selectedId);

  async function run(contract: string, method: string, args: TxArg[], label: string) {
    if (wrongWallet) { setMessage(`Switch to the ops wallet (${ops.slice(0, 8)}…) first.`); return; }
    if (!contract) { setMessage(`Unable to ${label}. No pool is configured.`); return; }
    try {
      setMessage(`Building ${label} transaction…`);
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setMessage(`${label} submitted. Transaction ${result.hash ?? result.status ?? 'accepted'}`);
    } catch (error) {
      setMessage(`Unable to ${label}. ${errorMessage(error)}`);
    }
  }

  const review = invoices.filter((i) => i.status === 'Registered' || i.status === 'Verified');
  const visible = showAll ? invoices : review;
  const poolByAddress = new Map(pools.map((p) => [p.address, p]));

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#6b7280' }}>
        <span>Network: <strong>{network.includes('Test') ? 'Testnet' : network}</strong></span>
        <span>Ops wallet: <strong>{ops.slice(0, 8)}…</strong>{wrongWallet ? ' (switch needed)' : ''}</span>
        <span>Indexer: <strong>{indexerLag === 0 ? 'up to date' : `${indexerLag} ledgers behind`}</strong></span>
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>Pool context</h2>
        <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 8px' }}>
          Used for whitelisting, epoch close and admin multisig. Invoice actions use the pool shown on the invoice.
        </p>
        <PoolSelect pools={pools} value={pool} onChange={setPool} />
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Invoices to review</h2>
          <button onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show review queue' : 'Show all invoices'}</button>
        </div>
        <p style={{ fontSize: 12, color: '#6b7280', margin: '8px 0 14px' }}>
          {showAll ? 'All indexed invoices.' : 'Registered and verified invoices waiting for ops.'}
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>
              {['ID', 'Customer', 'Pool', 'Status', 'USDT value', 'Fingerprint', 'Action'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '8px 10px', background: '#f9fafb', color: '#4b5563' }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {visible.map((i) => {
                const p = poolByAddress.get(i.pool);
                return (
                  <tr key={i.id}>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3', fontVariantNumeric: 'tabular-nums' }}>
                      {i.id}
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}>{i.shipper_id}</td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}>
                      <PoolBadge
                        label={p?.label ?? i.pool.slice(0, 8)}
                        address={i.pool}
                        deprecated={p?.deprecated ?? false}
                      />
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}><StatusBadge status={i.status} /></td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}><NumberCell value={i.face_value} /></td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}>
                      <span title={i.doc_hash}>{i.doc_hash.slice(0, 10)}…</span>
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          disabled={wrongWallet || i.status !== 'Registered' || !Number(rate)}
                          onClick={() => void run(registry, 'verify', [
                            { type: 'u64', value: i.id },
                            { type: 'i128', value: rate },
                          ], `verify invoice ${i.id}`)}
                        >Verify invoice</button>
                        <button onClick={() => setSelectedId(String(i.id))}>Select for risk</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr><td colSpan={7} style={{ padding: 12, color: '#9ca3af' }}>
                  No invoices in this view.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>Exchange rate</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <label htmlFor="fx-rate">NGN per USDT</label>
          <input
            id="fx-rate"
            value={rate}
            onChange={(e) => { setRate(e.target.value); setCustomRate(true); }}
            aria-describedby="fx-rate-help"
          />
          <span style={{ fontSize: 12, color: customRate ? '#92400e' : '#166534' }}>
            {customRate ? 'Custom rate' : 'Live rate'}
          </span>
          {customRate && <button onClick={() => { setCustomRate(false); if (quote) setRate(String(quote.rate)); }}>Use live rate again</button>}
          <button onClick={() => setPaused((v) => !v)}>{paused ? 'Resume live updates' : 'Pause live updates'}</button>
        </div>
        <p id="fx-rate-help" style={{ fontSize: 12, color: '#6b7280', margin: '8px 0 0' }}>
          {rateStatus}{quote ? ` ${quote.note}.` : ''} Ops reviews this rate and signs it with the verify transaction.
        </p>
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>Whitelist wallets</h2>
        <label htmlFor="wallets">Wallet addresses</label>
        <input
          id="wallets"
          value={wallets}
          onChange={(e) => setWallets(e.target.value)}
          aria-describedby="wallets-help"
          style={{ width: '100%', marginTop: 6 }}
        />
        <p id="wallets-help" style={{ fontSize: 12, color: '#6b7280', margin: '6px 0 12px' }}>
          Separate addresses with commas. Only KYC-passed wallets should be added.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={() => void run(pool, 'whitelist', [{ type: 'address[]', value: wallets }], 'whitelist wallets')}>Whitelist wallets</button>
          <button onClick={() => void run(pool, 'unwhitelist', [{ type: 'address[]', value: wallets }], 'remove wallets')}>Remove from whitelist</button>
        </div>
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>Close epoch</h2>
        <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 12px' }}>
          Settle pending deposits and withdrawals and price both tranche shares for the selected pool.
        </p>
        <button onClick={() => void run(pool, 'close_epoch', [], 'close epoch')}>Close epoch</button>
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>Risk and repayments</h2>
        {selected ? (
          <>
            <p style={{ fontSize: 13, margin: '0 0 12px' }}>
              Invoice <strong>{selected.invoice_number}</strong> (ID {selected.id}) in{' '}
              {poolByAddress.get(selected.pool)?.label ?? selected.pool.slice(0, 8)} — {selected.status}.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              <button disabled={wrongWallet} onClick={() => void run(selected.pool, 'mark_late', [{ type: 'u64', value: selected.id }], `flag invoice ${selected.id} late`)}>Mark late</button>
              <button disabled={wrongWallet} onClick={() => void run(selected.pool, 'mark_default', [{ type: 'u64', value: selected.id }], `flag invoice ${selected.id} defaulted`)}>Mark default</button>
            </div>
            <label htmlFor="repayment">USDT received from shipper</label>
            <input
              id="repayment"
              value={repayment}
              onChange={(e) => setRepayment(e.target.value)}
              aria-describedby="repayment-help"
              placeholder="1000.50"
            />
            <p id="repayment-help" style={{ fontSize: 12, color: '#6b7280', margin: '6px 0 12px' }}>
              Enter USDT as a human amount. The app converts it to the 7-decimal unit the contract expects.
            </p>
            <button
              disabled={wrongWallet || toUnits(repayment) === null}
              onClick={() => {
                const amount = toUnits(repayment);
                if (amount === null) return;
                void run(selected.pool, 'post_repayment', [
                  { type: 'u64', value: selected.id },
                  { type: 'i128', value: amount },
                  { type: 'string', value: 'ops-posted' },
                ], `post repayment for invoice ${selected.id}`);
              }}
            >Post repayment</button>
          </>
        ) : (
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
            Select an invoice from the table above to flag it late/default or post a repayment.
          </p>
        )}
      </section>

      <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 }}>
        <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>Admin multisig (two signatures)</h2>
        <MultisigAdmin pool={pool} registry={registry} admin={admin} />
      </section>

      <p role="status" aria-live="polite" style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>{message}</p>
    </div>
  );
}
