'use client';

import Link from 'next/link';
import {
  IconArrowRight,
  fmtMoney,
  fromUnits,
  isFundedStatus,
  toNum,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';
import { InvestorHomeNewView } from './investor-home-new.tsx';

export function InvestorHomeView() {
  const {
    loading,
    isConnectedWallet,
    selectedPool,
    assetSymbol,
    requests,
    invoices,
    stats,
    safeShares,
    riskShares,
    safeValue,
    riskValue,
    portfolioValue,
    invested,
  } = useInvestor();

  // If the user explicitly connected a brand-new wallet with zero shares and zero requests,
  // automatically show the "Overview before investing" screen (Screen 02).
  if (!loading && isConnectedWallet && safeShares === 0 && riskShares === 0 && requests.length === 0) {
    return <InvestorHomeNewView />;
  }

  const pending = requests.filter((r) => r.status === 'pending' || r.status === 'partial');
  const pendingDeposits = pending.filter((r) => r.kind === 'deposit');
  const pendingDepositTotal = pendingDeposits.reduce((s, r) => s + fromUnits(r.amount), 0);

  const seniorPrice = selectedPool?.seniorPrice ?? 1;
  const juniorPrice = selectedPool?.juniorPrice ?? 1;
  const seniorDeltaPct = (seniorPrice - 1) * 100;
  const juniorDeltaPct = (juniorPrice - 1) * 100;
  const delta = portfolioValue - invested;

  // Live invoice counts scoped strictly to the selected pool (only Funded/Repaid/Late/Defaulted count as funded)
  const poolInvoices = selectedPool
    ? invoices.filter((inv) => inv.pool === selectedPool.address)
    : [];
  const fundedPoolInvoices = poolInvoices.filter((i) => isFundedStatus(i.status));
  const fundedCount = selectedPool ? fundedPoolInvoices.length : toNum(stats?.funded, 0);
  const repaidCount = selectedPool ? poolInvoices.filter((i) => i.status === 'Repaid').length : toNum(stats?.repaid, 0);
  const lateCount = selectedPool ? poolInvoices.filter((i) => i.status === 'Late').length : toNum(stats?.late, 0);
  const defaultedCount = selectedPool ? poolInvoices.filter((i) => i.status === 'Defaulted').length : toNum(stats?.defaulted, 0);
  const waitingCount = selectedPool
    ? poolInvoices.filter((i) => i.status === 'Funded').length
    : Math.max(0, fundedCount - repaidCount - lateCount - defaultedCount);
  const paidOutTotal = selectedPool
    ? fundedPoolInvoices.reduce((s, i) => s + fromUnits(i.advance), 0)
    : fromUnits(stats?.funded_amount);

  // Worked example from live pool config (defaults match 85% advance, 12% discount, 1% servicing, 0.5% protocol)
  const cfg = selectedPool?.config;
  const lateAfterDays = toNum(cfg?.late_after_days, 30) || 30;
  const exampleFace = 120_000;
  const advRate = toNum(cfg?.advance_rate_bps, 8500) / 10_000;
  const discRate = toNum(cfg?.discount_rate_bps, 1200) / 10_000;
  const servRate = toNum(cfg?.servicing_fee_bps, 100) / 10_000;
  const protRate = toNum(cfg?.protocol_fee_bps, 50) / 10_000;
  const exAdvance = exampleFace * advRate;
  const exIncome = (exAdvance * discRate * 30) / 365;
  const exFees = exampleFace * (servRate + protRate);
  const exHoldback = Math.max(0, exampleFace - exAdvance - exIncome - exFees);

  const nextRoundSub = pendingDeposits.length === 1
    ? `Our team closes each round by hand. Your ${fmtMoney(pendingDepositTotal)} ${assetSymbol} deposit will go in then.`
    : pendingDeposits.length > 1
      ? `Our team closes each round by hand. Your ${fmtMoney(pendingDepositTotal)} ${assetSymbol} across ${pendingDeposits.length} deposits will go in then.`
      : pending.length > 0
        ? `Our team closes each round by hand. Your ${pending.length} waiting request${pending.length === 1 ? '' : 's'} will be handled then.`
        : 'Our team closes each round by hand. Any new deposit or cash-out request will be handled then.';

  const totalBar = waitingCount + repaidCount + lateCount + defaultedCount;

  return (
    <InvestorShell active="overview">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="au-label freight">{selectedPool?.name ?? 'Loading pool…'}</span>
          <h1 className="au-h1">Overview</h1>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/move?mode=out" className="au-btn secondary">Cash out</Link>
          <Link href="/move" className="au-btn primary">
            Invest{' '}
            <span className="ic">
              <IconArrowRight />
            </span>
          </Link>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="au-card" style={{ flex: '2 1 560px', display: 'grid', gap: 28, minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div className="au-stat">
              <span className="au-label">Your investment is worth</span>
              <div className="v hero">
                {loading ? <span className="au-skel lg" style={{ minWidth: 180, height: 42 }} /> : (
                  <>
                    {fmtMoney(portfolioValue)}
                    <small>{assetSymbol}</small>
                  </>
                )}
              </div>
              <span className={delta < -0.005 ? 'au-delta down' : 'au-delta'}>
                {loading ? <span className="au-skel sm" style={{ minWidth: 120 }} /> : `${delta < -0.005 ? '↓' : '↑'} ${fmtMoney(Math.abs(delta))} since you started`}
              </span>
            </div>
            <div className="au-stat" style={{ textAlign: 'right' }}>
              <span className="au-label plain" style={{ justifyContent: 'flex-end' }}>You put in</span>
              <div className="v md">{loading ? <span className="au-skel md" /> : fmtMoney(invested)}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            <div style={{ display: 'grid', gap: 10, padding: 20, border: '1px solid var(--line)', borderRadius: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>Safe share</span>
                <span className="au-chip positive">Paid first</span>
              </div>
              <div className="au-stat">
                <div className="v md">
                  {loading ? <span className="au-skel md" /> : (
                    <>
                      {fmtMoney(safeValue)}{' '}
                      <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{assetSymbol}</span>
                    </>
                  )}
                </div>
                <span className="sub">
                  {fmtMoney(safeShares, 0)} shares × {seniorPrice.toFixed(4)}
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10, padding: 20, border: '1px solid var(--line)', borderRadius: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>Riskier share</span>
                <span className="au-chip warning">Takes losses first</span>
              </div>
              <div className="au-stat">
                <div className="v md">
                  {loading ? <span className="au-skel md" /> : (
                    <>
                      {fmtMoney(riskValue)}{' '}
                      <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{assetSymbol}</span>
                    </>
                  )}
                </div>
                <span className="sub">
                  {fmtMoney(riskShares, 0)} shares × {juniorPrice.toFixed(4)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="au-feature" style={{ flex: '1 1 320px', display: 'grid', gap: 24, alignContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="au-mark">
              <i /><i /><i /><i />
            </span>
            <span className="au-chip" style={{ background: 'rgba(255,255,255,.16)', color: 'var(--on-brand)' }}>
              {pending.length} request{pending.length === 1 ? '' : 's'} waiting
            </span>
          </div>
          <div className="au-stat">
            <span className="au-label">Next round closes</span>
            <div className="v lg">Date to be set</div>
            <span className="sub">{nextRoundSub}</span>
          </div>
          <Link
            href="/activity"
            className="au-btn"
            style={{ background: 'var(--on-brand)', color: 'var(--ink)', justifySelf: 'start' }}
          >
            See your requests{' '}
            <span className="ic" style={{ background: 'var(--ink)', color: 'var(--on-brand)' }}>
              <IconArrowRight />
            </span>
          </Link>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">The pool today</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          <div className="au-card quiet au-stat">
            <span className="au-label plain">Pool value</span>
            <div className="v md">{fmtMoney(selectedPool?.value ?? 0)}</div>
            <span className="sub">{assetSymbol}, at the last round</span>
          </div>
          <div className="au-card quiet au-stat">
            <span className="au-label positive" style={{ color: 'var(--ink-3)' }}>Safe share price</span>
            <div className="v md">{seniorPrice.toFixed(4)}</div>
            <span className="sub" style={{ color: seniorDeltaPct >= 0 ? 'var(--positive)' : 'var(--negative)' }}>
              {seniorDeltaPct === 0
                ? 'At opening price'
                : `${seniorDeltaPct > 0 ? '↑' : '↓'} ${Math.abs(seniorDeltaPct).toFixed(2)}% since the pool started`}
            </span>
          </div>
          <div className="au-card quiet au-stat">
            <span className="au-label plain">Riskier share price</span>
            <div className="v md">{juniorPrice.toFixed(4)}</div>
            <span className="sub" style={{ color: juniorDeltaPct < 0 ? 'var(--negative)' : juniorDeltaPct > 0 ? 'var(--positive)' : 'var(--ink-3)' }}>
              {juniorDeltaPct === 0
                ? 'At opening price'
                : juniorDeltaPct < 0
                  ? `↓ ${Math.abs(juniorDeltaPct).toFixed(2)}%${defaultedCount > 0 ? `, after ${defaultedCount === 1 ? 'one invoice wasn’t' : `${defaultedCount} invoices weren’t`} repaid` : ''}`
                  : `↑ ${juniorDeltaPct.toFixed(2)}% since the pool started`}
            </span>
          </div>
          <div className="au-card quiet au-stat">
            <span className="au-label plain">Paid out to carriers</span>
            <div className="v md">{fmtMoney(paidOutTotal, 0)}</div>
            <span className="sub">{assetSymbol}, across {fundedCount} invoice{fundedCount === 1 ? '' : 's'}</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="au-card" style={{ flex: '1 1 420px', display: 'grid', gap: 20, alignContent: 'start' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="au-h2">How the invoices are doing</h2>
            <Link href="/track">Track record</Link>
          </div>
          <div style={{ display: 'flex', height: 12, gap: 2, background: totalBar === 0 ? 'var(--surface-100)' : undefined }}>
            {waitingCount > 0 && <div style={{ flex: waitingCount, background: 'var(--brand)' }} />}
            {repaidCount > 0 && <div style={{ flex: repaidCount, background: 'var(--positive)' }} />}
            {lateCount > 0 && <div style={{ flex: lateCount, background: 'var(--warning)' }} />}
            {defaultedCount > 0 && <div style={{ flex: defaultedCount, background: 'var(--negative)' }} />}
          </div>
          <div style={{ display: 'grid' }}>
            <div className="au-kv">
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, background: 'var(--brand)' }} />
                Waiting for the customer to pay
              </span>
              <span>{waitingCount}</span>
            </div>
            <div className="au-kv">
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, background: 'var(--positive)' }} />
                Paid back
              </span>
              <span>{repaidCount}</span>
            </div>
            <div className="au-kv">
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, background: 'var(--warning)' }} />
                Late (over {lateAfterDays} days)
              </span>
              <span>{lateCount}</span>
            </div>
            <div className="au-kv" style={{ borderBottom: 0 }}>
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, background: 'var(--negative)' }} />
                Not repaid
              </span>
              <span>{defaultedCount}</span>
            </div>
          </div>
        </div>

        <div className="au-card" style={{ flex: '1 1 420px', display: 'grid', gap: 20, alignContent: 'start' }}>
          <h2 className="au-h2">Where each invoice’s money goes</h2>
          <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
            Example: a {fmtMoney(exampleFace, 0)} USDT invoice, {Math.round(advRate * 100)}% paid upfront, repaid in 30 days.
          </p>
          <div style={{ display: 'flex', height: 12, gap: 2 }}>
            <div style={{ flex: exAdvance, background: 'var(--brand)' }} />
            <div style={{ flex: exIncome, minWidth: 5, background: 'var(--navy)' }} />
            <div style={{ flex: exFees, minWidth: 5, background: 'var(--ink-3)' }} />
            <div style={{ flex: exHoldback, background: 'var(--freight)' }} />
          </div>
          <div style={{ display: 'grid' }}>
            <div className="au-kv">
              <span>Back to the pool first</span>
              <span>{fmtMoney(exAdvance)}</span>
            </div>
            <div className="au-kv">
              <span>Earned by investors</span>
              <span>{fmtMoney(exIncome)}</span>
            </div>
            <div className="au-kv">
              <span>Fees (servicing and platform)</span>
              <span>{fmtMoney(exFees)}</span>
            </div>
            <div className="au-kv" style={{ borderBottom: 0 }}>
              <span>Back to the haulage company</span>
              <span>{fmtMoney(exHoldback)}</span>
            </div>
          </div>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
        Test network with test USDT. Figures are from the test pool. Returns are not guaranteed.
      </p>
    </InvestorShell>
  );
}
