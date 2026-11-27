'use client';

import { useEffect, useState } from 'react';
import { errorMessage, performAction, PoolSelect, useWallet, type PoolOption, type TxArg } from '@audacity/ui';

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
        const time = result.fetchedAt.slice(11, 16);
        setRateStatus(`${result.stale ? 'Stale rate' : 'Live rate'}: ${new Intl.NumberFormat().format(result.rate)} NGN per USDT from ${result.source}, ${time} UTC.`);
      } catch (error) {
        if (!cancelled) setRateStatus(`Live rate unavailable. ${errorMessage(error)}`);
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
    if (!contract) { setMessage('Unable to build the transaction. No pool or registry is configured.'); return; }
    if (signer === 'admin') {
      setMessage('This action needs two admin keys. Use the Admin multisig section below.');
      return;
    }
    try {
      setMessage('Building transaction…');
      const source = wallet.address ?? await wallet.connect();
      if (signer === 'ops' && ops && source !== ops) {
        setMessage(`Switch to the ops wallet (${ops.slice(0, 8)}…) in Varial first.`);
        return;
      }
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setMessage(`${method.replace(/_/g, ' ')} submitted. Transaction ${result.hash ?? 'accepted'}`);
    } catch (error) {
      setMessage(`Unable to complete ${method.replace(/_/g, ' ')}. ${errorMessage(error)}`);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <PoolSelect pools={pools} value={pool} onChange={setPool} allowCustom />
      <p style={{ fontSize: 12, color: '#6b7280', margin: 0 }}>
        Ops actions sign with {ops ? `${ops.slice(0, 8)}…` : 'the ops key from /config'} in Varial.
        Whitelisting, verification, epoch close, risk flags and repayments are ops actions.
        Pause and parameter changes are in the Admin multisig section below.
      </p>
      <label>Invoice ID <input value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} /></label>
      <label>
        NGN per USDT (ops confirms the signed rate)
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input value={fxRate} onChange={(e) => setFxRate(e.target.value)} />
          <button disabled={!quote} onClick={() => quote && setFxRate(String(quote.rate))}>Use live rate</button>
        </div>
      </label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>
        {rateStatus || 'Loading live rate…'}
        {quote && <> — {quote.note}</>}
      </p>
      <label>Repayment amount <input value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>Enter USDT in the smallest units: 10,000,000 units = 1 USDT.</p>
      <label>Wallets to whitelist <input value={wallets} onChange={(e) => setWallets(e.target.value)} style={{ width: '100%' }} /></label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>Separate wallet addresses with commas.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => void run('whitelist', [{ type: 'address[]', value: wallets }])}>Whitelist wallets</button>
        <button onClick={() => void run('unwhitelist', [{ type: 'address[]', value: wallets }])}>Remove from whitelist</button>
        <button onClick={() => void run('verify', [
          { type: 'u64', value: invoiceId },
          { type: 'i128', value: fxRate },
        ], registry)}>Verify invoice</button>
        <button onClick={() => void run('close_epoch')}>Close epoch</button>
        <button disabled title="Use the Admin multisig section below" onClick={() => void run('set_paused', [{ type: 'bool', value: true }], undefined, 'admin')}>Pause</button>
        <button disabled title="Use the Admin multisig section below" onClick={() => void run('set_paused', [{ type: 'bool', value: false }], undefined, 'admin')}>Unpause</button>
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
