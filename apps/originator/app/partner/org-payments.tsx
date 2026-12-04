'use client';

import Link from 'next/link';
import {
  fmtCompact,
  fmtMoney,
  formatDateShort,
  fromUnits,
  humanCustomerLabel,
  toNum,
  unixToMs,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

export function OrgPaymentsView() {
  const { invoices, fxRate } = useOriginator();
  const nowMs = Date.now();

  const nairaOf = (inv: typeof invoices[number]) =>
    toNum(inv.face_value_local, 0) || fromUnits(inv.face_value) * fxRate;

  const lateInvoices = invoices.filter((i) => i.status === 'Late');
  const defaultedInvoices = invoices.filter((i) => i.status === 'Defaulted');
  const needsAttention = [...lateInvoices, ...defaultedInvoices];

  const comingUp = invoices
    .filter((i) => i.status === 'Funded' || i.status === 'Verified')
    .sort((a, b) => toNum(a.due_date, 0) - toNum(b.due_date, 0));

  const due30List = comingUp.filter((i) => {
    const due = unixToMs(i.due_date);
    if (!due) return false;
    const diff = due - nowMs;
    return diff >= 0 && diff <= 30 * 86_400_000;
  });
  const due30Total = due30List.reduce((s, i) => s + nairaOf(i), 0);
  const due30Count = due30List.length;

  const lateTotal = lateInvoices.reduce((s, i) => s + nairaOf(i), 0);
  const unpaidTotal = defaultedInvoices.reduce(
    (s, i) => s + Math.max(0, nairaOf(i) - fromUnits(i.repaid) * fxRate),
    0,
  );

  return (
    <OriginatorShell active="payments">
      <div style={{ display: 'grid', gap: 6, maxWidth: 680 }}>
        <h1 className="au-h1">Payments due</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          What your customers owe and when. Customers pay in naira into Audacity’s collection account; our team adds it to the pool, and you get the rest after fees.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <div className="au-card au-stat">
          <span className="au-label plain">Due in the next 30 days</span>
          <div className="v lg">₦{fmtCompact(due30Total)}</div>
          <span className="sub">{due30Count} invoice{due30Count === 1 ? '' : 's'}</span>
        </div>
        <div className="au-card au-stat">
          <span className="au-label plain">Late</span>
          <div className="v lg" style={{ color: 'var(--warning)' }}>₦{fmtCompact(lateTotal)}</div>
          <span className="sub">{lateInvoices.length} invoice{lateInvoices.length === 1 ? '' : 's'}</span>
        </div>
        <div className="au-card au-stat">
          <span className="au-label plain">Not repaid</span>
          <div className="v lg" style={{ color: 'var(--negative)' }}>₦{fmtCompact(unpaidTotal)}</div>
          <span className="sub">Still owed on {defaultedInvoices.length} invoice{defaultedInvoices.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">Needs attention</h2>
        <div className="au-scroll">
          <table className="au-table" style={{ minWidth: 960 }}>
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Carrier</th>
                <th className="r">Amount</th>
                <th>Due</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {needsAttention.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                    No late or defaulted invoices.
                  </td>
                </tr>
              ) : (
                needsAttention.map((inv) => {
                  const dueMs = unixToMs(inv.due_date);
                  const daysLate = dueMs ? Math.max(1, Math.round((nowMs - dueMs) / 86_400_000)) : 30;
                  const recNaira = fromUnits(inv.repaid) * fxRate;
                  const invNum = inv.invoice_number || `INV-${inv.id}`;
                  return (
                    <tr key={String(inv.id)}>
                      <td className="key">
                        <Link href={`/invoice?id=${encodeURIComponent(String(inv.id))}`} style={{ color: 'inherit' }}>
                          {invNum}
                        </Link>
                      </td>
                      <td>{humanCustomerLabel(inv.shipper_id)}</td>
                      <td>{inv.seller_ref || 'Carrier'}</td>
                      <td className="r">₦{fmtMoney(nairaOf(inv), 0)}</td>
                      <td>{formatDateShort(dueMs)}</td>
                      <td>
                        {inv.status === 'Defaulted' ? (
                          <span className="au-chip negative">
                            Not repaid{recNaira > 0 ? ` · ₦${fmtCompact(recNaira)} received` : ''}
                          </span>
                        ) : (
                          <span className="au-chip warning">{daysLate} days late</span>
                        )}
                      </td>
                      <td className="r">
                        <Link href={`/invoice?id=${encodeURIComponent(String(inv.id))}`} className="au-btn secondary sm">
                          {inv.status === 'Late' ? 'Remind customer' : 'View'}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">Coming up</h2>
        <div className="au-scroll">
          <table className="au-table" style={{ minWidth: 960 }}>
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Carrier</th>
                <th className="r">Amount</th>
                <th>Due</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {comingUp.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                    No upcoming customer payments.
                  </td>
                </tr>
              ) : (
                comingUp.slice(0, 12).map((inv) => {
                  const dueMs = unixToMs(inv.due_date);
                  const diffDays = dueMs ? Math.round((dueMs - nowMs) / 86_400_000) : 0;
                  const invNum = inv.invoice_number || `INV-${inv.id}`;
                  return (
                    <tr key={String(inv.id)}>
                      <td className="key">
                        <Link href={`/invoice?id=${encodeURIComponent(String(inv.id))}`} style={{ color: 'inherit' }}>
                          {invNum}
                        </Link>
                      </td>
                      <td>{humanCustomerLabel(inv.shipper_id)}</td>
                      <td>{inv.seller_ref || 'Carrier'}</td>
                      <td className="r">₦{fmtMoney(nairaOf(inv), 0)}</td>
                      <td>{formatDateShort(dueMs)}</td>
                      <td>
                        <span className={`au-chip ${diffDays < 0 ? 'warning' : ''}`}>
                          {diffDays > 0 ? `In ${diffDays} days` : diffDays === 0 ? 'Due today' : `${Math.abs(diffDays)} days past due`}
                        </span>
                      </td>
                      <td />
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="au-card quiet" style={{ display: 'grid', gap: 12 }}>
        <h2 className="au-h2">Collection account for your customers</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 32px' }}>
          <div className="au-kv"><span>Bank</span><span>Testnet Collection Bank</span></div>
          <div className="au-kv"><span>Account name</span><span>Audacity Receivables Collections</span></div>
          <div className="au-kv"><span>Account number</span><span className="data">Assigned at production</span></div>
          <div className="au-kv"><span>Reference</span><span>The invoice number</span></div>
        </div>
      </div>
    </OriginatorShell>
  );
}
