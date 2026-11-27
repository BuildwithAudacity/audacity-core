'use client';

import { useState } from 'react';
import { performAction, PoolSelect, useWallet, type PoolOption, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export function AdminActions({ pools, registry }: { pools: PoolOption[]; registry: string }) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools[0]?.address ?? '');
  const [invoiceId, setInvoiceId] = useState('1');
  const [fxRate, setFxRate] = useState('1500');
  const [amount, setAmount] = useState('0');
  const [wallets, setWallets] = useState('');
  const [message, setMessage] = useState('');

  async function run(method: string, args: TxArg[] = [], contractOverride?: string) {
    const contract = contractOverride ?? pool;
    if (!contract) { setMessage('error: no pool or registry configured'); return; }
    try {
      setMessage('building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setMessage(`${method} submitted: ${result.hash ?? 'accepted'}`);
    } catch (error) {
      setMessage(`error: ${String(error)}`);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <PoolSelect pools={pools} value={pool} onChange={setPool} allowCustom />
      <label>Invoice ID <input value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} /></label>
      <label>NGN/USDT rate <input value={fxRate} onChange={(e) => setFxRate(e.target.value)} /></label>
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
        <button onClick={() => void run('set_paused', [{ type: 'bool', value: true }])}>Pause</button>
        <button onClick={() => void run('set_paused', [{ type: 'bool', value: false }])}>Unpause</button>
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
