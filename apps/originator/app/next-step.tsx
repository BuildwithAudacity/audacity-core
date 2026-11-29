'use client';

import { NextStep, PrimaryButton } from '@audacity/ui';
import { FundInvoiceButton } from './fund-button.tsx';

type Rules = { minTenorDays: number; maxTenorDays: number };
type Invoice = {
  id: string; pool: string; status: string;
  issue_date: string | number; due_date: string | number;
};

export function OriginatorNextStep({
  invoices,
  originator,
  rules,
  hasPool,
  availablePools,
}: {
  invoices: Invoice[];
  originator: string;
  rules: Rules;
  hasPool: boolean;
  availablePools: string[];
}) {
  const ready = invoices.find((i) => {
    const tenorDays = Math.floor((Number(i.due_date) - Number(i.issue_date)) / 86400);
    return i.status === 'Verified'
      && availablePools.includes(i.pool)
      && tenorDays >= rules.minTenorDays
      && tenorDays <= rules.maxTenorDays;
  });

  if (!hasPool) {
    return (
      <NextStep
        sentence="Ask admin to assign a pool before you register an invoice."
        reason="Without a pool, an invoice cannot be funded."
        action={<span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>No action available yet.</span>}
      />
    );
  }

  if (ready) {
    return (
      <NextStep
        sentence={`Invoice ${ready.id} is verified and ready for an advance.`}
        reason="Fund it now, or use Fund invoice on its row below."
        action={(
          <FundInvoiceButton
            pool={ready.pool}
            id={String(ready.id)}
            originator={originator}
            status={ready.status}
            issueDate={ready.issue_date}
            dueDate={ready.due_date}
            rules={rules}
            primary
          />
        )}
      />
    );
  }

  return (
    <NextStep
      sentence="Register your next invoice to bring it into the pool."
      reason="Upload a document, choose a payment window and sign with the originator wallet."
      action={(
        <PrimaryButton onClick={() => document.getElementById('submit-invoice')?.scrollIntoView({ behavior: 'smooth' })}>
          Register invoice
        </PrimaryButton>
      )}
    />
  );
}
