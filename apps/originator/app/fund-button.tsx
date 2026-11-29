'use client';

import { useState } from 'react';
import { ActionResult, errorMessage, performAction, PrimaryButton, useWallet } from '@audacity/ui';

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
  primary = false,
}: {
  pool: string;
  id: string;
  originator: string;
  status: string;
  issueDate: string | number;
  dueDate: string | number;
  rules: Rules;
  primary?: boolean;
}) {
  const wallet = useWallet();
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');
  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);
  const tenorDays = Math.floor((Number(dueDate) - Number(issueDate)) / 86400);
  const badTenor = tenorDays < rules.minTenorDays || tenorDays > rules.maxTenorDays;

  // Mirror the pool's fund_invoice checks so the button explains a rejection
  // before the user pays a transaction fee for error #106 (InvalidConfig).
  const reason = wrongWallet
    ? `Switch to the originator wallet (${originator.slice(0, 8)}…) first.`
    : status !== 'Verified'
      ? `Only verified invoices can be funded. This one is ${status}.`
      : badTenor
        ? `Payment window is ${tenorDays} days. The pool requires ${rules.minTenorDays} to ${rules.maxTenorDays} days.`
        : !pool ? 'No pool is configured.' : '';

  async function fund() {
    setResultHash('');
    if (reason || !pool) { setMessage(reason || 'No pool is configured.'); return; }
    try {
      setMessage('Building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({
        apiUrl: API_URL,
        source,
        contract: pool,
        method: 'fund_invoice',
        args: [{ type: 'u64', value: id }],
        sign: wallet.sign,
      });
      setResultHash(result.hash ?? '');
      setMessage('Invoice funded.');
    } catch (error) {
      setMessage(`Unable to fund the invoice. ${errorMessage(error)}`);
    }
  }

  return (
    <div>
      {primary ? (
        <PrimaryButton disabled={Boolean(reason)} title={reason || `Fund invoice ${id}`} onClick={() => void fund()}>
          Fund invoice {id}
        </PrimaryButton>
      ) : (
        <button disabled={Boolean(reason)} title={reason || `Fund invoice ${id}`} onClick={() => void fund()}>
          Fund invoice
        </button>
      )}
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') || reason ? 'error' : message.startsWith('Invoice funded') ? 'success' : 'info'}
        hash={resultHash}
      />
    </div>
  );
}
