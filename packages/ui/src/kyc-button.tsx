'use client';

import { useState } from 'react';
import { Button } from './button.tsx';
import { errorMessage } from './actions.ts';
import { useWallet } from './wallet.tsx';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** Starts a Persona identity check and opens the hosted verification flow. */
export function VerifyIdentityButton({ label = 'Verify identity' }: { label?: string }) {
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function start() {
    setBusy(true);
    setMessage('');
    try {
      const source = wallet.address ?? await wallet.connect();
      const response = await fetch(`${API_URL}/kyc/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: source }),
      });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? `HTTP ${response.status}`);
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setMessage(`Unable to start verification. ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <Button variant="outline" disabled={busy} onClick={() => void start()}>
        {busy ? 'Opening verification…' : label}
      </Button>
      {message && <p className="text-xs text-red-700">{message}</p>}
    </div>
  );
}
