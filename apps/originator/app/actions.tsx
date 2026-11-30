'use client';

import { useState } from 'react';
import {
  ActionResult, Advanced, Button, errorMessage, Input, Label, performAction, PoolSelect,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useWallet,
  type PoolOption, type TxArg,
} from '@audacity/ui';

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
  const [resultHash, setResultHash] = useState('');

  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);
  const dueDate = String(issueDate + windowDays * 86400);
  const badTenor = windowDays < rules.minTenorDays || windowDays > rules.maxTenorDays;
  const validReference = REFERENCE_PATTERN.test(number);
  const selectedPool = pools.find((p) => p.address === pool);

  async function run(contract: string, method: string, args: TxArg[]) {
    setResultHash('');
    if (wrongWallet) { setMessage('Switch to the originator wallet in Varial first.'); return; }
    if (!contract) { setMessage('Unable to register the invoice. No pool or registry is configured.'); return; }
    try {
      setMessage('Building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setResultHash(result.hash ?? '');
      setMessage(`Invoice registered${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
    } catch (error) {
      setMessage(`Unable to register the invoice. ${errorMessage(error)}`);
    }
  }

  async function uploadDocument() {
    setResultHash('');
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
    <div className="ui-form">
      {selectedPool && (
        <p style={{ fontSize: 13, margin: 0 }}>
          Your pool: <strong>{selectedPool.label}</strong> — {selectedPool.assetLabel ?? 'asset'}
        </p>
      )}
      <Advanced label="Choose a different pool">
        <PoolSelect pools={availablePools} value={pool} onChange={setPool} />
      </Advanced>
      {!availablePools.length && (
        <ActionResult tone="error" message="No pool is assigned to you. Ask admin to add one before registering invoices." />
      )}

      {wrongWallet && (
        <ActionResult
          tone="error"
          message={`Varial is connected to ${wallet.address?.slice(0, 8)}…, not the originator (${originator.slice(0, 8)}…). Use Switch account to change it.`}
        />
      )}

      <Label>Customer</Label>
      <Input value={shipper} onChange={(e) => setShipper(e.target.value)} />
      <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: 0 }}>The company that owes the invoice.</p>

      <Label>Invoice reference (from your document)</Label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Input
          value={number}
          onChange={(e) => setNumber(e.target.value.trim().toUpperCase())}
          className="flex-1"
        />
        <Button variant="ghost" onClick={() => setNumber(makeReference())}>New reference</Button>
      </div>
      <p style={{ fontSize: 11, color: validReference ? 'var(--text-secondary)' : 'var(--danger-text)', margin: 0 }}>
        Generated for you. Edit it if your document uses a different reference.
        Use 4–40 letters, numbers or hyphens.
      </p>

      <Label>Invoice amount (NGN)</Label>
      <Input value={faceLocal} onChange={(e) => setFaceLocal(e.target.value)} />

      <Label>When will your customer pay?</Label>
      <Select value={String(windowDays)} onValueChange={(v) => { if (v !== null) setWindowDays(Number(v)); }}>
        <SelectTrigger className="w-full max-w-[420px]">
          <SelectValue>{windowDays} days</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {[30, 45, 60, 90].map((days) => (
            <SelectItem key={days} value={String(days)}>{days} days</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p style={{ fontSize: 11, color: badTenor ? 'var(--danger-text)' : 'var(--text-secondary)', margin: 0 }}>
        Issue {issueLabel} → Due {dueLabel} ({windowDays} days). The pool accepts {rules.minTenorDays} to {rules.maxTenorDays} days.
      </p>

      <Label>Invoice document</Label>
      <Input
        type="file"
        onChange={(e) => { setFile(e.target.files?.[0] ?? null); setDocHash(''); }}
      />
      <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: 0 }}>We compute the SHA-256 fingerprint from the file you choose.</p>
      {docHash && <p style={{ fontSize: 11, color: 'var(--text-secondary)' }}>SHA-256: {docHash}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button onClick={() => void uploadDocument()}>Upload document</Button>
        <Button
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
        >Register invoice</Button>
      </div>
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') || message.startsWith('Switch') || message.startsWith('Choose') ? 'error' : message.startsWith('Invoice registered') ? 'success' : 'info'}
        hash={resultHash}
      />
    </div>
  );
}
