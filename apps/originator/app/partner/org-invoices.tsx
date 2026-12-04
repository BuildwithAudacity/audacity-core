'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  IconArrowRight,
  IconSearch,
  fmtMoney,
  formatDateShort,
  fromUnits,
  humanCustomerLabel,
  toNum,
  unixToMs,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

type FilterKey = 'all' | 'checking' | 'ready' | 'funded' | 'late' | 'repaid';

function orgStatus(status: string): { k: FilterKey | 'unpaid' | 'rejected'; label: string; chip: string } {
  switch (status) {
    case 'Registered':
      return { k: 'checking', label: 'Being checked', chip: '' };
    case 'Verified':
      return { k: 'ready', label: 'Ready to draw', chip: 'brand' };
    case 'Funded':
      return { k: 'funded', label: 'Paid out', chip: 'brand' };
    case 'Late':
      return { k: 'late', label: 'Late', chip: 'warning' };
    case 'Defaulted':
      return { k: 'unpaid', label: 'Not repaid', chip: 'negative' };
    case 'Repaid':
      return { k: 'repaid', label: 'Repaid', chip: 'positive' };
    case 'Rejected':
      return { k: 'rejected', label: 'Returned', chip: 'negative' };
    default:
      return { k: 'checking', label: status, chip: '' };
  }
}

export function OrgInvoicesView() {
  const { invoices, fxRate } = useOriginator();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');

  const sorted = useMemo(
    () => [...invoices].sort((a, b) => toNum(b.id, 0) - toNum(a.id, 0)),
    [invoices],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((inv) => {
      const st = orgStatus(inv.status);
      const matchTab =
        filter === 'all' ||
        st.k === filter ||
        (filter === 'late' && st.k === 'unpaid');
      if (!matchTab) return false;
      if (!q) return true;
      const hay = [
        inv.invoice_number || `INV-${inv.id}`,
        inv.seller_ref || '',
        inv.shipper_id || '',
        humanCustomerLabel(inv.shipper_id),
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [sorted, filter, query]);

  const tabs: Array<[FilterKey, string]> = [
    ['all', 'All'],
    ['checking', 'Being checked'],
    ['ready', 'Ready to draw'],
    ['funded', 'Paid out'],
    ['late', 'Late'],
    ['repaid', 'Repaid'],
  ];

  return (
    <OriginatorShell active="invoices">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <h1 className="au-h1">Invoices</h1>
          <p style={{ margin: 0, color: 'var(--ink-2)' }}>
            Every invoice you’ve added for your carriers, and where it is.
          </p>
        </div>
        <Link href="/add" className="au-btn primary">
          Add invoice{' '}
          <span className="ic">
            <IconArrowRight />
          </span>
        </Link>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div className="au-seg" style={{ flexWrap: 'wrap' }}>
          {tabs.map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={filter === k ? 'on' : ''}
              onClick={() => setFilter(k)}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="au-input" style={{ height: 36, minWidth: 290 }}>
          <span style={{ color: 'var(--ink-3)' }}>
            <IconSearch size="s14" />
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoice, carrier or customer"
            aria-label="Search invoices"
          />
        </label>
      </div>

      <div className="au-scroll">
        <table className="au-table" style={{ minWidth: 1000 }}>
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Carrier</th>
              <th>Customer</th>
              <th className="r">Invoice amount</th>
              <th className="r">Paid out (USDT)</th>
              <th>Customer pays by</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '28px 12px' }}>
                  {invoices.length === 0 ? 'Loading invoices…' : 'No invoices match this filter.'}
                </td>
              </tr>
            ) : (
              visible.map((inv) => {
                const st = orgStatus(inv.status);
                const faceUsdt = fromUnits(inv.face_value) || (toNum(inv.face_value_local, 0) / fxRate);
                const naira = toNum(inv.face_value_local, 0) || faceUsdt * fxRate;
                const adv = fromUnits(inv.advance);
                const invNum = inv.invoice_number || `INV-${inv.id}`;
                return (
                  <tr key={String(inv.id)}>
                    <td className="key">
                      <Link href={`/invoice?id=${encodeURIComponent(String(inv.id))}`} style={{ color: 'inherit' }}>
                        {invNum}
                      </Link>
                    </td>
                    <td>{inv.seller_ref || 'Carrier'}</td>
                    <td>{humanCustomerLabel(inv.shipper_id)}</td>
                    <td className="r">
                      <div style={{ display: 'grid' }}>
                        <span style={{ color: 'var(--ink)' }}>₦{fmtMoney(naira, 0)}</span>
                        <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>≈ {fmtMoney(faceUsdt)} USDT</span>
                      </div>
                    </td>
                    <td className="r">{fmtMoney(adv)}</td>
                    <td>{formatDateShort(unixToMs(inv.due_date))}</td>
                    <td>
                      <span className={`au-chip ${st.chip}`}>{st.label}</span>
                    </td>
                    <td className="r">
                      {st.k === 'ready' ? (
                        <Link href={`/draw?id=${encodeURIComponent(String(inv.id))}`} className="au-btn primary sm">
                          Draw
                        </Link>
                      ) : (
                        <Link href={`/invoice?id=${encodeURIComponent(String(inv.id))}`} className="au-btn ghost sm">
                          View
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
        Showing {visible.length} of {invoices.length} invoices. USDT values use today’s rate of ₦{fmtMoney(fxRate, 0)} per USDT.
      </p>
    </OriginatorShell>
  );
}
