'use client';

import { useState } from 'react';
import { performAction, useWallet } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** Fund button that lives on an existing invoice row, not in the new-invoice form. */
export function FundInvoiceButton({
  pool,
  id,
  originator,
}: {
  pool: string;
  id: string;
  originator: string;
}) {
  const wallet = useWallet();
  const [message, setMessage] = useState('');
  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);

  async function fund() {
    if (wrongWallet) {
      setMessage(`switch to the originator wallet (${originator.slice(0, 8)}…)`);
      return;
    }
    if (!pool) { setMessage('no pool configured'); return; }
    try {
      setMessage('building…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({
        apiUrl: API_URL,
        source,
        contract: pool,
        method: 'fund_invoice',
        args: [{ type: 'u64', value: id }],
        sign: wallet.sign,
      });
      setMessage(result.hash ? `${result.hash.slice(0, 8)}…` : 'accepted');
    } catch (error) {
      setMessage(String(error));
    }
  }

  return (
    <div>
      <button
        disabled={wrongWallet || !pool}
        title={wrongWallet ? 'Switch to the originator account first' : `Fund invoice ${id}`}
        onClick={() => void fund()}
      >
        Fund
      </button>
      {message && <div style={{ fontSize: 10, color: '#6b7280', maxWidth: 120, wordBreak: 'break-all' }}>{message}</div>}
    </div>
  );
}
