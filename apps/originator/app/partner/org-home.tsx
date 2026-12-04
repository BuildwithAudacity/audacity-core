'use client';

import Link from 'next/link';
import {
  IconArrowRight,
  IconSealCheck,
  fmtMoney,
  formatDateShort,
  fromUnits,
  humanCustomerLabel,
  isFundedStatus,
  toNum,
  unixToMs,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

export function OrgHomeView() {
  const { invoices, pools, stats, fxRate } = useOriginator();

  const totalInvoices = invoices.length;
  const checkingCount = invoices.filter((i) => i.status === 'Registered').length;
  const readyInvoices = invoices.filter((i) => i.status === 'Verified');
  const fundedInvoices = invoices.filter((i) => isFundedStatus(i.status));
  const fundedCount = invoices.length > 0 ? fundedInvoices.length : toNum(stats?.funded, 0);
  const repaidCount = invoices.filter((i) => i.status === 'Repaid').length;
  const lateCount = invoices.filter((i) => i.status === 'Late').length;
  const defaultedCount = invoices.filter((i) => i.status === 'Defaulted').length;
  const waitingCount = invoices.filter((i) => i.status === 'Funded').length;

  const paidOutTotal = invoices.length > 0
    ? fundedInvoices.reduce((s, i) => s + fromUnits(i.advance), 0)
    : fromUnits(stats?.funded_amount);
  const paidBackTotal = invoices.reduce((s, i) => s + fromUnits(i.repaid), 0);

  const advRateFor = (poolAddr: string) => {
    const p = pools.find((x) => x.address === poolAddr);
    return toNum(p?.config?.advance_rate_bps, 8500) / 10_000;
  };

  // Max advance available across Verified invoices using each pool's live advance_rate_bps
  const readyMaxUsdt = readyInvoices.reduce((s, inv) => {
    const faceUsdt = fromUnits(inv.face_value) || (toNum(inv.face_value_local, 0) / fxRate);
    return s + faceUsdt * advRateFor(inv.pool);
  }, 0);

  const featuredReady = readyInvoices[0] ?? null;
  const featuredMax = featuredReady
    ? (fromUnits(featuredReady.face_value) || toNum(featuredReady.face_value_local, 0) / fxRate) * advRateFor(featuredReady.pool)
    : 0;

  // Payments due from customers (Funded, Late, Defaulted sorted by due date)
  const dueRows = invoices
    .filter((i) => i.status === 'Funded' || i.status === 'Late' || i.status === 'Defaulted')
    .sort((a, b) => toNum(a.due_date, 0) - toNum(b.due_date, 0))
    .slice(0, 5);

  const nowMs = Date.now();
  const totalBar = waitingCount + repaidCount + lateCount + defaultedCount;

  return (
    <OriginatorShell active="overview">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="au-label freight">Partner</span>
          <h1 className="au-h1">Overview</h1>
        </div>
        <Link href="/add" className="au-btn primary">
          Add invoice{' '}
          <span className="ic">
            <IconArrowRight />
          </span>
        </Link>
      </div>

      {featuredReady && (
        <div className="au-banner" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <IconSealCheck />
          <span style={{ flex: 1, minWidth: 260 }}>
            <b>{featuredReady.invoice_number || `INV-${featuredReady.id}`} has been checked.</b>{' '}
            You can draw up to {fmtMoney(featuredMax)} USDT for {featuredReady.seller_ref || 'your carrier'} now.
          </span>
          <Link href={`/draw?id=${encodeURIComponent(String(featuredReady.id))}`} className="au-btn primary sm">
            Draw advance
          </Link>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="au-card" style={{ flex: '2 1 560px', display: 'grid', gap: 28, minWidth: 0 }}>
          <div className="au-stat">
            <span className="au-label">Paid out to your carriers</span>
            <div className="v hero">
              {fmtMoney(paidOutTotal)}
              <small>USDT</small>
            </div>
            <span className="sub">Across {fundedCount} invoice{fundedCount === 1 ? '' : 's'} since you joined</span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 24,
              borderTop: '1px solid var(--line)',
              paddingTop: 24,
            }}
          >
            <div className="au-stat">
              <span className="au-label plain">Invoices</span>
              <div className="v md">{totalInvoices}</div>
            </div>
            <div className="au-stat">
              <span className="au-label plain">Being checked</span>
              <div className="v md">{checkingCount}</div>
            </div>
            <div className="au-stat">
              <span className="au-label plain">Paid back</span>
              <div className="v md">{fmtMoney(paidBackTotal, 0)}</div>
              <span className="sub">USDT</span>
            </div>
            <div className="au-stat">
              <span className="au-label plain">Late or not repaid</span>
              <div className="v md" style={{ color: lateCount + defaultedCount > 0 ? 'var(--negative)' : undefined }}>
                {lateCount + defaultedCount}
              </div>
            </div>
          </div>
        </div>

        <div className="au-feature" style={{ flex: '1 1 320px', display: 'grid', gap: 24, alignContent: 'space-between' }}>
          <span className="au-mark">
            <i /><i /><i /><i />
          </span>
          <div className="au-stat">
            <span className="au-label">Ready to draw</span>
            <div className="v lg">
              {readyInvoices.length} invoice{readyInvoices.length === 1 ? '' : 's'}
            </div>
            <span className="sub">
              {readyInvoices.length > 0
                ? `Up to ${fmtMoney(readyMaxUsdt)} USDT you can pay your carriers today.`
                : 'Once Audacity checks a submitted invoice, it will appear here ready to draw.'}
            </span>
          </div>
          <Link
            href="/invoices"
            className="au-btn"
            style={{ background: 'var(--on-brand)', color: 'var(--ink)', justifySelf: 'start' }}
          >
            See invoices{' '}
            <span className="ic" style={{ background: 'var(--ink)', color: 'var(--on-brand)' }}>
              <IconArrowRight />
            </span>
          </Link>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="au-card" style={{ flex: '3 1 520px', display: 'grid', gap: 16, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="au-h2">Payments due from customers</h2>
            <Link href="/payments">See all</Link>
          </div>
          <div className="au-scroll" style={{ border: 0 }}>
            <table className="au-table" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th className="r">Amount</th>
                  <th>Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {dueRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                      No customer payments currently outstanding.
                    </td>
                  </tr>
                ) : (
                  dueRows.map((inv) => {
                    const dueMs = unixToMs(inv.due_date);
                    const diffDays = dueMs ? Math.round((dueMs - nowMs) / 86_400_000) : 0;
                    const naira = toNum(inv.face_value_local, 0) || fromUnits(inv.face_value) * fxRate;
                    const isLate = inv.status === 'Late' || (inv.status === 'Funded' && diffDays < 0);
                    const isDefault = inv.status === 'Defaulted';
                    return (
                      <tr key={String(inv.id)}>
                        <td className="key">
                          <Link href={`/invoice?id=${encodeURIComponent(String(inv.id))}`} style={{ color: 'inherit' }}>
                            {inv.invoice_number || `INV-${inv.id}`}
                          </Link>
                        </td>
                        <td>{humanCustomerLabel(inv.shipper_id)}</td>
                        <td className="r">₦{fmtMoney(naira, 0)}</td>
                        <td>{formatDateShort(dueMs)}</td>
                        <td>
                          {isDefault ? (
                            <span className="au-chip negative">Not repaid</span>
                          ) : isLate ? (
                            <span className="au-chip warning">
                              {Math.abs(diffDays) > 0 ? `${Math.abs(diffDays)} days late` : 'Late'}
                            </span>
                          ) : (
                            <span className="au-chip">
                              {diffDays > 0 ? `in ${diffDays} days` : 'Due soon'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="au-card" style={{ flex: '2 1 320px', display: 'grid', gap: 16, alignContent: 'start' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="au-h2">Your track record</h2>
            <a href="/investor/track">Public page</a>
          </div>
          <div style={{ display: 'flex', height: 12, gap: 2, background: totalBar === 0 ? 'var(--surface-100)' : undefined }}>
            {waitingCount > 0 && <div style={{ flex: waitingCount, background: 'var(--brand)' }} />}
            {repaidCount > 0 && <div style={{ flex: repaidCount, background: 'var(--positive)' }} />}
            {lateCount > 0 && <div style={{ flex: lateCount, background: 'var(--warning)' }} />}
            {defaultedCount > 0 && <div style={{ flex: defaultedCount, background: 'var(--negative)' }} />}
          </div>
          <div style={{ display: 'grid' }}>
            <div className="au-kv"><span>Waiting for customers</span><span>{waitingCount}</span></div>
            <div className="au-kv"><span>Repaid</span><span>{repaidCount}</span></div>
            <div className="au-kv"><span>Late</span><span>{lateCount}</span></div>
            <div className="au-kv" style={{ borderBottom: 0 }}><span>Not repaid</span><span>{defaultedCount}</span></div>
          </div>
          <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
            Investors see this record when choosing your pool.
          </p>
        </div>
      </div>
    </OriginatorShell>
  );
}
