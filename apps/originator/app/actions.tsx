'use client';

import { useState } from 'react';
import { performAction, useWallet, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface PoolOption {
  address: string;
  label: string;
  asset: string;
}

export function OriginatorActions({
  pools,
  registry,
}: {
  pools: PoolOption[];
  registry: string;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools[0]?.address ?? '');
  const [faceLocal, setFaceLocal] = useState('150000000');
  const [shipper, setShipper] = useState('SHIP-A');
  const [number, setNumber] = useState('TRK-100');
  const [docHash, setDocHash] = useState('a'.repeat(64));
  const [invoiceId, setInvoiceId] = useState('1');
  const [message, setMessage] = useState('');

  async function run(contract: string, method: string, args: TxArg[]) {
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

  async function registerDocument() {
    try {
      const response = await fetch(`${API_URL}/documents`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          invoiceId: Number(invoiceId), objectKey: `invoices/${invoiceId}.pdf`,
          sha256: docHash, mime: 'application/pdf', uploadedBy: wallet.address ?? 'originator',
        }),
      });
      setMessage(response.ok ? 'document hash registered' : `document failed: ${response.status}`);
    } catch (error) { setMessage(String(error)); }
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label>Pool
        <select value={pool} onChange={(e) => setPool(e.target.value)} style={{ width: '100%' }}>
          {!pools.length && <option value="">No pools available</option>}
          {pools.map((option) => (
            <option key={option.address} value={option.address}>
              {option.label} — {option.asset}
            </option>
          ))}
        </select>
      </label>
      <label>Invoice ID <input value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} /></label>
      <label>Shipper <input value={shipper} onChange={(e) => setShipper(e.target.value)} /></label>
      <label>Invoice number <input value={number} onChange={(e) => setNumber(e.target.value)} /></label>
      <label>Face value (NGN) <input value={faceLocal} onChange={(e) => setFaceLocal(e.target.value)} /></label>
      <label>Document SHA-256 <input value={docHash} onChange={(e) => setDocHash(e.target.value)} style={{ width: '100%' }} /></label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => void registerDocument()}>Register document hash</button>
        <button onClick={() => void run(registry, 'register', [
          { type: 'address', value: pool },
          { type: 'address', value: wallet.address ?? '' },
          { type: 'string', value: 'Trucki' },
          { type: 'string', value: shipper },
          { type: 'string', value: number },
          { type: 'i128', value: faceLocal },
          { type: 'u64', value: '1700000000' },
          { type: 'u64', value: '1700259200' },
          { type: 'bytes32', value: docHash },
        ])}>Register onchain</button>
        <button onClick={() => void run(pool, 'fund_invoice', [{ type: 'u64', value: invoiceId }])}>Fund invoice</button>
      </div>
      {message && <p style={{ color: '#6b7280', fontSize: 13 }}>{message}</p>}
    </div>
  );
}
