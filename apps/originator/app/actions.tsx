'use client';

import { useState } from 'react';
import { errorMessage, performAction, PoolSelect, useWallet, type PoolOption, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const REFERENCE_PATTERN = /^[A-Z0-9-]{4,40}$/;

/** A valid, readable reference that does not require the user to invent one. */
function makeReference(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TRK-${ymd}-${suffix}`;
}

export function OriginatorActions({
  pools,
  registry,
  originator,
  rules,
  defaultPool,
}: {
  pools: PoolOption[];
  registry: string;
  originator: string;
  rules: { minTenorDays: number; maxTenorDays: number };
  defaultPool: string;
}) {
  const wallet = useWallet();
  const availablePools = pools.filter((p) => !p.deprecated);
  const [pool, setPool] = useState(
    (defaultPool && availablePools.some((p) => p.address === defaultPool) ? defaultPool : availablePools[0]?.address) ?? '',
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [faceLocal, setFaceLocal] = useState('150000000');
  const [shipper, setShipper] = useState('SHIP-A');
  const [number, setNumber] = useState(() => makeReference());
  const [issueDate] = useState(() => Math.floor(Date.now() / 1000));
  const [windowDays, setWindowDays] = useState(
    () => Math.min(Math.max(45, rules.minTenorDays), rules.maxTenorDays),
  );
  const [file, setFile] = useState<File | null>(null);
  const [docHash, setDocHash] = useState('');
  const [message, setMessage] = useState('');

  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);
  const dueDate = String(issueDate + windowDays * 86400);
  const badTenor = windowDays < rules.minTenorDays || windowDays > rules.maxTenorDays;
  const validReference = REFERENCE_PATTERN.test(number);
  const selectedPool = pools.find((p) => p.address === pool);

  async function run(contract: string, method: string, args: TxArg[]) {
    if (wrongWallet) { setMessage('Switch to the originator wallet in Varial first.'); return; }
    if (!contract) { setMessage('Unable to register the invoice. No pool or registry is configured.'); return; }
    try {
      setMessage('Building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setMessage(`Invoice registered. Transaction ${result.hash ?? result.status ?? 'accepted'}`);
    } catch (error) {
      setMessage(`Unable to register the invoice. ${errorMessage(error)}`);
    }
  }

  async function uploadDocument() {
    if (!file) { setMessage('Choose a file first.'); return; }
    try {
      setMessage('Computing document fingerprint…');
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
      setMessage(`${result.linked ? 'Document fingerprint' : 'Draft fingerprint (invoice not onchain yet)'}: ${result.sha256}`);
    } catch (error) { setMessage(`Unable to compute the document fingerprint. ${errorMessage(error)}`); }
  }

  const issueLabel = new Date(issueDate * 1000).toISOString().slice(0, 10);
  const dueLabel = new Date(Number(dueDate) * 1000).toISOString().slice(0, 10);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {selectedPool && (
        <p style={{ fontSize: 13, margin: 0 }}>
          Your pool: <strong>{selectedPool.label}</strong> — {selectedPool.assetLabel ?? 'asset'}
        </p>
      )}
      <button
        onClick={() => setShowAdvanced((v) => !v)}
        style={{ justifySelf: 'start', background: 'none', border: 'none', padding: 0, color: '#2563eb', fontSize: 12 }}
      >
        {showAdvanced ? 'Hide pool options' : 'Advanced — choose a pool'}
      </button>
      {showAdvanced && (
        <PoolSelect pools={availablePools} value={pool} onChange={setPool} />
      )}
      {!availablePools.length && (
        <p style={{ fontSize: 12, color: '#991b1b', margin: 0 }}>
          No pool is assigned to you. Ask admin to add one before registering invoices.
        </p>
      )}

      {wrongWallet && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: 10, borderRadius: 8, fontSize: 13 }}>
          Varial is connected to {wallet.address?.slice(0, 8)}…, not the originator ({originator.slice(0, 8)}…).
          Use Switch account to change it before registering or funding.
        </div>
      )}

      <label>Customer <input value={shipper} onChange={(e) => setShipper(e.target.value)} /></label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>The company that owes the invoice.</p>

      <label>
        Invoice reference (from your document)
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            value={number}
            onChange={(e) => setNumber(e.target.value.trim().toUpperCase())}
            style={{ flex: 1 }}
          />
          <button onClick={() => setNumber(makeReference())}>New reference</button>
        </div>
      </label>
      <p style={{ fontSize: 11, color: validReference ? '#6b7280' : '#b91c1c', margin: 0 }}>
        Generated for you. Edit it if your document uses a different reference.
        Use 4–40 letters, numbers or hyphens.
      </p>

      <label>Invoice amount (NGN) <input value={faceLocal} onChange={(e) => setFaceLocal(e.target.value)} /></label>

      <label>
        When will your customer pay?
        <select value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}>
          <option value={30}>30 days</option>
          <option value={45}>45 days</option>
          <option value={60}>60 days</option>
          <option value={90}>90 days</option>
        </select>
      </label>
      <p style={{ fontSize: 11, color: badTenor ? '#b91c1c' : '#6b7280', margin: 0 }}>
        Issue {issueLabel} → Due {dueLabel} ({windowDays} days). The pool accepts {rules.minTenorDays} to {rules.maxTenorDays} days.
      </p>

      <label>Invoice document
        <input
          type="file"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setDocHash(''); }}
          style={{ width: '100%' }}
        />
      </label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>We compute the SHA-256 fingerprint from the file you choose.</p>
      {docHash && <p style={{ fontSize: 11, color: '#6b7280' }}>SHA-256: {docHash}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => void uploadDocument()}>Upload document</button>
        <button
          disabled={!docHash || wrongWallet || badTenor || !validReference || !pool}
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
        >Register invoice</button>
      </div>
      {message && <p style={{ color: '#6b7280', fontSize: 13 }}>{message}</p>}
    </div>
  );
}
