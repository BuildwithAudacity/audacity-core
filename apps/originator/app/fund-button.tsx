'use client';

import { useState } from 'react';
import { performAction, useWallet } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Rules = { minTenorDays: number; maxTenorDays: number };

/** Fund button that lives on an existing invoice row, not in the new-invoice form. */
export function FundInvoiceButton({
  pool,
  id,
  originator,
  status,
  issueDate,
  dueDate,
  rules,
}: {
  pool: string;
  id: string;
  originator: string;
  status: string;
  issueDate: string | number;
  dueDate: string | number;
  rules: Rules;
}) {
  const wallet = useWallet();
  const [message, setMessage] = useState('');
  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);
  const tenorDays = Math.floor((Number(dueDate) - Number(issueDate)) / 86400);
  const badTenor = tenorDays < rules.minTenorDays || tenorDays > rules.maxTenorDays;

  // Mirror the pool's fund_invoice checks so the button explains a rejection
  // before the user pays a transaction fee for error #106 (InvalidConfig).
  const reason = wrongWallet
    ? `switch to the originator wallet (${originator.slice(0, 8)}…)`
    : status !== 'Verified'
      ? `only Verified invoices can be funded (this one is ${status})`
      : badTenor
        ? `tenor ${tenorDays}d; pool requires ${rules.minTenorDays}–${rules.maxTenorDays}d`
        : !pool ? 'no pool configured' : '';

  async function fund() {
    if (reason || !pool) { setMessage(reason || 'no pool configured'); return; }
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
      <button disabled={Boolean(reason)} title={reason || `Fund invoice ${id}`} onClick={() => void fund()}>
        Fund
      </button>
      {message && <div style={{ fontSize: 10, color: '#6b7280', maxWidth: 130, wordBreak: 'break-all' }}>{message}</div>}
    </div>
  );
}
