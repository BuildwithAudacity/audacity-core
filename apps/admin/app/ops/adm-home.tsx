'use client';

import Link from 'next/link';
import {
  IconAlertCircle,
  IconCycle,
  IconHandCoins,
  IconSealCheck,
  IconWallet,
  fmtMoney,
  formatDateShort,
  ledgerToMs,
  toNum,
} from '@audacity/ui';
import { AdminShell } from './admin-shell.tsx';
import { useAdmin } from './admin-context.tsx';

export function AdmHomeView() {
  const {
    loading,
    selectedPool,
    invoices,
    requests,
    epochs,
    kycRows,
    whitelistMap,
    fxRate,
    fxPaused,
    fxBusy,
    fxErr,
    setFxPaused,
    health,
  } = useAdmin();

  const poolInvoices = selectedPool
    ? invoices.filter((i) => i.pool === selectedPool.address)
    : invoices;
  const scoped = poolInvoices.length > 0 ? poolInvoices : invoices;

  const waitingCheck = scoped.filter((i) => i.status === 'Registered');
  const checkedNotDrawn = scoped.filter((i) => i.status === 'Verified');
  const paidOut = scoped.filter((i) => i.status === 'Funded');
  const lateOrDefault = scoped.filter((i) => i.status === 'Late' || i.status === 'Defaulted');

  const pendingWallets = kycRows.filter((k) => !whitelistMap[k.wallet]);
  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const pendingDeposits = pendingRequests.filter((r) => r.kind === 'deposit').length;
  const pendingWithdraws = pendingRequests.filter((r) => r.kind !== 'deposit').length;

  const latestEpoch = epochs[0] ?? selectedPool?.lastEpoch ?? null;
  const latestEpochNum = latestEpoch ? toNum(latestEpoch.epoch, 0) : 0;
  const nextEpochNum = latestEpochNum + 1;
  const latestCloseMs = latestEpoch?.day ? ledgerToMs(latestEpoch.day, health?.chainLedger) : null;

  const firstToCheck = waitingCheck[0];
  const firstFunded = paidOut[0];
  const firstLate = lateOrDefault[0];

  const todoItems = [
    {
      icon: <IconSealCheck />,
      title: `${waitingCheck.length} invoice${waitingCheck.length === 1 ? '' : 's'} to check`,
      sub: firstToCheck
        ? `${firstToCheck.invoice_number || `INV-${firstToCheck.id}`} is waiting for document and rate review.`
        : 'All submitted invoices have been reviewed.',
      href: '/review',
      cta: 'Start checking',
    },
    {
      icon: <IconHandCoins />,
      title: `${paidOut.length} funded invoice${paidOut.length === 1 ? '' : 's'} awaiting payment`,
      sub: firstFunded
        ? `Post customer repayments for ${firstFunded.invoice_number || `INV-${firstFunded.id}`} when naira arrives.`
        : 'No funded invoices awaiting collection.',
      href: '/payments',
      cta: 'Post payment',
    },
    {
      icon: <IconAlertCircle />,
      title: `${lateOrDefault.length} late or defaulted invoice${lateOrDefault.length === 1 ? '' : 's'}`,
      sub: firstLate
        ? `${firstLate.invoice_number || `INV-${firstLate.id}`} needs follow-up or status update.`
        : 'No overdue invoices right now.',
      href: '/payments',
      cta: 'Review',
    },
    {
      icon: <IconWallet />,
      title: `${pendingWallets.length} wallet${pendingWallets.length === 1 ? '' : 's'} waiting for approval`,
      sub: pendingWallets.length > 0
        ? 'Their identity checks have passed.'
        : `${kycRows.length} KYC-passed wallet${kycRows.length === 1 ? '' : 's'} currently tracked.`,
      href: '/wallets',
      cta: 'Approve wallets',
    },
    {
      icon: <IconCycle />,
      title: `Round ${nextEpochNum} is ready to close`,
      sub: `${pendingRequests.length} request${pendingRequests.length === 1 ? '' : 's'} waiting: ${pendingDeposits} investment${pendingDeposits === 1 ? '' : 's'}, ${pendingWithdraws} cash-out${pendingWithdraws === 1 ? '' : 's'}.`,
      href: '/round',
      cta: 'Close the round',
    },
  ];

  return (
    <AdminShell active="overview">
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="au-label">Audacity team</span>
        <h1 className="au-h1">Overview</h1>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <Link href="/review" className="au-card au-stat" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="au-label brand">Waiting to be checked</span>
          <div className="v lg">{loading ? <span className="au-skel lg" style={{ minWidth: 56 }} /> : waitingCheck.length}</div>
          <span className="sub">Invoices from partners</span>
        </Link>
        <div className="au-card au-stat">
          <span className="au-label plain">Checked, not drawn yet</span>
          <div className="v lg">{loading ? <span className="au-skel lg" style={{ minWidth: 56 }} /> : checkedNotDrawn.length}</div>
          <span className="sub">Partners can draw these</span>
        </div>
        <div className="au-card au-stat">
          <span className="au-label plain">Paid out</span>
          <div className="v lg">{loading ? <span className="au-skel lg" style={{ minWidth: 56 }} /> : paidOut.length}</div>
          <span className="sub">Waiting for customers</span>
        </div>
        <Link href="/payments" className="au-card au-stat" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="au-label plain">Late or not repaid</span>
          <div className="v lg" style={{ color: lateOrDefault.length > 0 ? 'var(--negative)' : undefined }}>
            {loading ? <span className="au-skel lg" style={{ minWidth: 56 }} /> : lateOrDefault.length}
          </div>
          <span className="sub">Need follow-up</span>
        </Link>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="au-card" style={{ flex: '2 1 560px', display: 'grid', minWidth: 0 }}>
          <h2 className="au-h2" style={{ marginBottom: 4 }}>To do today</h2>
          {todoItems.map((item, idx) => (
            <div
              key={item.title}
              style={{
                display: 'flex',
                gap: 16,
                alignItems: 'center',
                padding: '16px 0',
                borderBottom: idx < todoItems.length - 1 ? '1px solid var(--line)' : 0,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  width: 36,
                  height: 36,
                  display: 'grid',
                  placeItems: 'center',
                  background: 'var(--surface-50)',
                  color: 'var(--ink)',
                }}
              >
                {item.icon}
              </span>
              <span style={{ flex: 1, display: 'grid', minWidth: 220 }}>
                <span style={{ fontWeight: 500 }}>{item.title}</span>
                <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{item.sub}</span>
              </span>
              <Link href={item.href} className="au-btn secondary sm">
                {item.cta}
              </Link>
            </div>
          ))}
        </div>

        <div style={{ flex: '1 1 320px', display: 'grid', gap: 24, alignContent: 'start' }}>
          <div className="au-feature" style={{ display: 'grid', gap: 20 }}>
            <span className="au-mark">
              <i /><i /><i /><i />
            </span>
            <div className="au-stat">
              <span className="au-label">Pool value at last round</span>
              <div className="v lg">
                {fmtMoney(selectedPool?.value ?? 0)}
                <small style={{ color: 'var(--on-brand-2)' }}>USDT</small>
              </div>
              <span className="sub">
                {latestEpochNum > 0
                  ? `Round ${latestEpochNum}${latestCloseMs ? ` · closed ${formatDateShort(latestCloseMs)}` : ''}`
                  : 'No round closed yet'}
              </span>
            </div>
          </div>

          <div className="au-card" style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="au-h2">Exchange rate</h2>
              <span className={`au-chip ${fxPaused ? 'warning' : 'positive'}`}>
                {fxPaused ? 'Paused' : 'Live'}
              </span>
            </div>
            <div className="au-stat">
              <div className="v md">
                ₦{fmtMoney(fxRate)}{' '}
                <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>per USDT</span>
              </div>
              <span className="sub">
                Used when checking invoices and posting naira payments. You confirm it each time you sign.
              </span>
            </div>
            {fxErr && (
              <div className="au-banner negative" style={{ fontSize: 12 }}>
                <span>{fxErr}</span>
              </div>
            )}
            <button
              type="button"
              className="au-btn secondary sm"
              style={{ justifySelf: 'start' }}
              disabled={fxBusy}
              onClick={() => void setFxPaused(!fxPaused)}
            >
              {fxBusy ? 'Sign in wallet…' : fxPaused ? 'Resume live rate' : 'Pause live rate'}
            </button>
          </div>

          <div className="au-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <h2 className="au-h2">Indexer & network</h2>
              {health ? (
                <span className={`au-chip ${(health.lag ?? 0) <= 30 ? 'positive' : 'warning'}`}>
                  {(health.lag ?? 0) <= 30 ? 'Synced' : `${health.lag} ledgers behind`}
                </span>
              ) : (
                <span className="au-skel sm" />
              )}
            </div>
            <div className="au-kv">
              <span>Chain ledger</span>
              <span className="data">{health?.chainLedger ? `#${health.chainLedger.toLocaleString('en-US')}` : '—'}</span>
            </div>
            <div className="au-kv">
              <span>Indexed ledger</span>
              <span className="data">{health?.indexerLedger ? `#${health.indexerLedger.toLocaleString('en-US')}` : '—'}</span>
            </div>
            <div className="au-kv" style={{ borderBottom: 0 }}>
              <span>Lag</span>
              <span className="data">
                {health?.lag !== undefined && health?.lag !== null
                  ? `${health.lag} ledger${health.lag === 1 ? '' : 's'} (~${health.lag * 5}s)`
                  : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
