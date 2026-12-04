'use client';

import Link from 'next/link';
import {
  IconAlertCircle,
  IconArrowRight,
  IconPools,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';

export function InvestorHomeNewView() {
  const { pools, selectedPool, assetSymbol, kyc, whitelisted } = useInvestor();
  const openPools = pools.filter((p) => !p.paused);
  const kycPassed = kyc?.status === 'passed';
  const needsSetup = !kycPassed || whitelisted === false;

  const poolNamesText = openPools.length > 0
    ? `${openPools.map((p) => p.name).join(' and ')} ${openPools.length === 1 ? 'is' : 'are'} open.`
    : 'Pools will appear here once open for requests.';

  return (
    <InvestorShell active="overview">
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="au-label">Welcome</span>
        <h1 className="au-h1">Overview</h1>
      </div>

      {needsSetup && (
        <div className="au-banner warning" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <IconAlertCircle />
          <span style={{ flex: 1, minWidth: 240 }}>
            <b>Finish setting up to invest.</b>{' '}
            {!kycPassed
              ? 'Verify your identity so our team can approve your wallet.'
              : `Your identity check passed — waiting for approval on ${selectedPool?.name ?? 'this pool'}.`}
          </span>
          <Link href="/start" className="au-btn secondary sm">Finish setting up</Link>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="au-card" style={{ flex: '2 1 560px', display: 'grid', gap: 28, minWidth: 0 }}>
          <div className="au-stat">
            <span className="au-label">Your investment is worth</span>
            <div className="v hero" style={{ color: 'var(--ink-3)' }}>
              0.00<small>{assetSymbol}</small>
            </div>
            <span className="sub">Your shares and their value will show here after your first round.</span>
          </div>
          <div className="au-empty" style={{ padding: '32px 24px' }}>
            <span style={{ color: 'var(--ink-3)' }}>
              <IconPools size="s32" />
            </span>
            <div style={{ fontWeight: 600, fontSize: 16 }}>No investments yet</div>
            <p>Pick a pool, choose the safe or riskier share, and send a request. It joins the pool at the next round.</p>
            <Link href="/pools" className="au-btn primary sm">See the pools</Link>
          </div>
        </div>

        <div className="au-feature" style={{ flex: '1 1 320px', display: 'grid', gap: 24, alignContent: 'space-between' }}>
          <span className="au-mark">
            <i /><i /><i /><i />
          </span>
          <div className="au-stat">
            <span className="au-label">Pools taking requests</span>
            <div className="v lg">{openPools.length}</div>
            <span className="sub">{poolNamesText}</span>
          </div>
          <Link
            href="/pools"
            className="au-btn"
            style={{ background: 'var(--on-brand)', color: 'var(--ink)', justifySelf: 'start' }}
          >
            Compare pools{' '}
            <span className="ic" style={{ background: 'var(--ink)', color: 'var(--on-brand)' }}>
              <IconArrowRight />
            </span>
          </Link>
        </div>
      </div>

      <div className="au-card quiet" style={{ display: 'grid', gap: 24 }}>
        <h2 className="au-h2">How investing works</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 32 }}>
          <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
            <span className="au-label brand">1 · Pick a pool</span>
            <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink-2)' }}>
              Each pool funds invoices from one partner. Compare their track records first.
            </span>
          </div>
          <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
            <span className="au-label brand">2 · Choose your share</span>
            <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink-2)' }}>
              Safe is paid first. Riskier can earn more but takes losses first.
            </span>
          </div>
          <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
            <span className="au-label brand">3 · Wait for the round</span>
            <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink-2)' }}>
              Your request goes in when our team closes the round. Cash out the same way.
            </span>
          </div>
        </div>
      </div>
    </InvestorShell>
  );
}
