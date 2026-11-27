'use client';

import { useEffect, useState } from 'react';
import { performAction, PoolSelect, useWallet, type PoolOption, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type FxQuote = {
  rate: number;
  source: string;
  fetchedAt: string;
  note: string;
  stale?: boolean;
};

export function AdminActions({
  pools,
  registry,
  ops,
}: {
  pools: PoolOption[];
  registry: string;
  ops: string;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools[0]?.address ?? '');
  const [invoiceId, setInvoiceId] = useState('1');
  const [fxRate, setFxRate] = useState('1500');
  const [quote, setQuote] = useState<FxQuote | null>(null);
  const [rateStatus, setRateStatus] = useState('');
  const [amount, setAmount] = useState('0');
  const [wallets, setWallets] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${API_URL}/fx-rate`, { cache: 'no-store' });
        const result = await response.json() as FxQuote & { error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
        setQuote(result);
        setRateStatus(`${result.stale ? 'stale ' : ''}live rate: ${result.rate} NGN/USDT from ${result.source}, ${result.fetchedAt.slice(11, 19)} UTC`);
      } catch (error) {
        if (!cancelled) setRateStatus(`live rate unavailable: ${String(error)}`);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 'ops' actions need the single ops key; 'admin' actions need the 2-of-3 multisig.
  async function run(
    method: string,
    args: TxArg[] = [],
    contractOverride?: string,
    signer: 'ops' | 'admin' = 'ops',
  ) {
    const contract = contractOverride ?? pool;
    if (!contract) { setMessage('error: no pool or registry configured'); return; }
    if (signer === 'admin') {
      setMessage('error: this action needs 2-of-3 admin multisig — use the CLI until the two-signature console is built');
      return;
    }
    try {
      setMessage('building transaction…');
      const source = wallet.address ?? await wallet.connect();
      if (signer === 'ops' && ops && source !== ops) {
        setMessage(`error: switch to the ops wallet (${ops.slice(0, 8)}…) in Varial first`);
        return;
      }
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setMessage(`${method} submitted: ${result.hash ?? 'accepted'}`);
    } catch (error) {
      setMessage(`error: ${String(error)}`);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <PoolSelect pools={pools} value={pool} onChange={setPool} allowCustom />
      <p style={{ fontSize: 12, color: '#6b7280', margin: 0 }}>
        Ops actions sign with {ops ? `${ops.slice(0, 8)}…` : 'the ops key from /config'} in Varial.
        Whitelist, verify, close epoch, risk flags and repayments are ops actions.
        Pause and parameter changes need the 2-of-3 admin multisig (CLI only for now).
      </p>
      <label>Invoice ID <input value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} /></label>
      <label>
        NGN/USDT rate (ops confirms the signed rate)
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input value={fxRate} onChange={(e) => setFxRate(e.target.value)} />
          <button disabled={!quote} onClick={() => quote && setFxRate(String(quote.rate))}>Use live rate</button>
        </div>
      </label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>
        {rateStatus || 'loading current rate…'}
        {quote && <> — {quote.note}</>}
      </p>
      <label>Repayment amount (7dp units) <input value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label>Wallets to whitelist (comma-separated) <input value={wallets} onChange={(e) => setWallets(e.target.value)} style={{ width: '100%' }} /></label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => void run('whitelist', [{ type: 'address[]', value: wallets }])}>Whitelist batch</button>
        <button onClick={() => void run('unwhitelist', [{ type: 'address[]', value: wallets }])}>Unwhitelist batch</button>
        <button onClick={() => void run('verify', [
          { type: 'u64', value: invoiceId },
          { type: 'i128', value: fxRate },
        ], registry)}>Verify invoice</button>
        <button onClick={() => void run('close_epoch')}>Close epoch</button>
        <button disabled title="Needs 2-of-3 admin multisig; use the CLI" onClick={() => void run('set_paused', [{ type: 'bool', value: true }], undefined, 'admin')}>Pause</button>
        <button disabled title="Needs 2-of-3 admin multisig; use the CLI" onClick={() => void run('set_paused', [{ type: 'bool', value: false }], undefined, 'admin')}>Unpause</button>
        <button onClick={() => void run('mark_late', [{ type: 'u64', value: invoiceId }])}>Mark late</button>
        <button onClick={() => void run('mark_default', [{ type: 'u64', value: invoiceId }])}>Mark default</button>
        <button onClick={() => void run('post_repayment', [
          { type: 'u64', value: invoiceId },
          { type: 'i128', value: amount },
          { type: 'string', value: 'ops-posted' },
        ])}>Post repayment</button>
      </div>
      {message && <p style={{ color: '#6b7280', fontSize: 13 }}>{message}</p>}
    </div>
  );
}
