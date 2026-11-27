'use client';

import { useState } from 'react';
import { performAction, PoolSelect, useWallet, type PoolOption, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export function OriginatorActions({
  pools,
  registry,
  originator,
  rules,
}: {
  pools: PoolOption[];
  registry: string;
  originator: string;
  rules: { minTenorDays: number; maxTenorDays: number };
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools[0]?.address ?? '');
  const [faceLocal, setFaceLocal] = useState('150000000');
  const [shipper, setShipper] = useState('SHIP-A');
  const [number, setNumber] = useState('TRK-100');
  const [issueDate, setIssueDate] = useState('1700000000');
  const [dueDate, setDueDate] = useState('1703888000'); // 45 days after issue: fundable
  const [file, setFile] = useState<File | null>(null);
  const [docHash, setDocHash] = useState('');
  const [message, setMessage] = useState('');

  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);
  const tenorDays = Math.floor((Number(dueDate) - Number(issueDate)) / 86400);
  const badTenor = !Number.isFinite(tenorDays)
    || tenorDays < rules.minTenorDays || tenorDays > rules.maxTenorDays;

  async function run(contract: string, method: string, args: TxArg[]) {
    if (wrongWallet) { setMessage('switch to the originator wallet in Varial first'); return; }
    if (!contract) { setMessage('error: no pool or registry configured'); return; }
    try {
      setMessage('building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setMessage(`${method} ${result.status ?? 'accepted'}: ${result.hash ?? ''}`);
    } catch (error) {
      setMessage(`error: ${String(error)}`);
    }
  }

  async function uploadDocument() {
    if (!file) { setMessage('choose a file first'); return; }
    try {
      setMessage('computing document fingerprint…');
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const response = await fetch(`${API_URL}/documents`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mime: file.type || 'application/octet-stream',
          contentBase64: btoa(binary),
          uploadedBy: wallet.address ?? 'originator',
        }),
      });
      const result = await response.json() as { sha256?: string; linked?: boolean; error?: string };
      if (!response.ok || !result.sha256) throw new Error(result.error ?? `HTTP ${response.status}`);
      setDocHash(result.sha256);
      setMessage(`${result.linked ? 'document fingerprint' : 'draft fingerprint (invoice not onchain yet)'}: ${result.sha256}`);
    } catch (error) { setMessage(String(error)); }
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <PoolSelect pools={pools} value={pool} onChange={setPool} />
      {wrongWallet && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: 10, borderRadius: 8, fontSize: 13 }}>
          Connected wallet {wallet.address?.slice(0, 8)}… is not the originator ({originator.slice(0, 8)}…).
          Switch the account in Varial before registering or funding.
        </div>
      )}
      <label>Shipper <input value={shipper} onChange={(e) => setShipper(e.target.value)} /></label>
      <label>Invoice number <input value={number} onChange={(e) => setNumber(e.target.value)} /></label>
      <label>Face value (NGN) <input value={faceLocal} onChange={(e) => setFaceLocal(e.target.value)} /></label>
      <label>Issue date (unix seconds) <input value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></label>
      <label>Due date (unix seconds) <input value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label>
      <p style={{ fontSize: 11, color: badTenor ? '#b91c1c' : '#6b7280', margin: 0 }}>
        Tenor: {Number.isFinite(tenorDays) ? tenorDays : '?'} days — the pool funds {rules.minTenorDays}–{rules.maxTenorDays} day invoices.
      </p>
      <label>Invoice document
        <input
          type="file"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setDocHash(''); }}
          style={{ width: '100%' }}
        />
      </label>
      {docHash && <p style={{ fontSize: 11, color: '#6b7280' }}>SHA-256: {docHash}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => void uploadDocument()}>Upload document & compute hash</button>
        <button
          disabled={!docHash || wrongWallet || badTenor}
          onClick={() => void run(registry, 'register', [
            { type: 'address', value: pool },
            { type: 'address', value: wallet.address ?? '' },
            { type: 'string', value: 'Trucki' },
            { type: 'string', value: shipper },
            { type: 'string', value: number },
            { type: 'i128', value: faceLocal },
            { type: 'u64', value: issueDate },
            { type: 'u64', value: dueDate },
            { type: 'bytes32', value: docHash },
          ])}
        >Register onchain</button>
      </div>
      {message && <p style={{ color: '#6b7280', fontSize: 13 }}>{message}</p>}
    </div>
  );
}
