'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  IconInfo,
  fmtMoney,
  shortAddr,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';

export function InvestorPoolsView() {
  const { pools, setSelectedPoolAddress } = useInvestor();
  const [filter, setFilter] = useState<'all' | 'open' | 'mine'>('all');

  const openPools = pools.filter((p) => !p.paused);
  const myPools = pools.filter((p) => p.hasPosition);

  const visible = filter === 'open'
    ? openPools
    : filter === 'mine'
      ? myPools
      : pools;

  return (
    <InvestorShell active="pools">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 8, maxWidth: 640 }}>
          <h1 className="au-h1">Pools</h1>
          <p style={{ margin: 0, color: 'var(--ink-2)' }}>
            Each pool funds invoices brought in by one partner. Pick a pool, then choose the safe or riskier share. Your request joins the pool at its next round.
          </p>
        </div>
        <div className="au-seg">
          <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            All · {pools.length}
          </button>
          <button type="button" className={filter === 'open' ? 'on' : ''} onClick={() => setFilter('open')}>
            Taking requests · {openPools.length}
          </button>
          <button type="button" className={filter === 'mine' ? 'on' : ''} onClick={() => setFilter('mine')}>
            Yours · {myPools.length}
          </button>
        </div>
      </div>

      <div className="au-scroll">
        <table className="au-table" style={{ minWidth: 1000 }}>
          <thead>
            <tr>
              <th>Pool</th>
              <th className="r">Pool value (USDT)</th>
              <th className="r">Safe share</th>
              <th className="r">Riskier share</th>
              <th>Invoices</th>
              <th>Next round</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '28px 12px' }}>
                  {pools.length === 0
                    ? 'Loading live pools…'
                    : filter === 'mine'
                      ? 'You do not hold shares in any pool yet.'
                      : 'No pools match this filter.'}
                </td>
              </tr>
            ) : (
              visible.map((p) => {
                const safePct = (p.seniorPrice - 1) * 100;
                const riskPct = (p.juniorPrice - 1) * 100;
                const safeColor = safePct > 0.001 ? '#0E7350' : safePct < -0.001 ? '#B42F25' : '#6B7079';
                const riskColor = riskPct > 0.001 ? '#0E7350' : riskPct < -0.001 ? '#B42F25' : '#6B7079';
                const safeChg = Math.abs(safePct) < 0.001
                  ? 'New pool'
                  : `${safePct > 0 ? '↑' : '↓'} ${Math.abs(safePct).toFixed(2)}%`;
                const riskChg = Math.abs(riskPct) < 0.001
                  ? 'New pool'
                  : `${riskPct > 0 ? '↑' : '↓'} ${Math.abs(riskPct).toFixed(2)}%`;
                const invSummary = p.invoiceCounts.funded > 0
                  ? `${p.invoiceCounts.funded} funded · ${p.invoiceCounts.late} late`
                  : 'None yet';
                const isOpen = !p.paused;
                return (
                  <tr key={p.address}>
                    <td>
                      <div style={{ display: 'grid', gap: 2 }}>
                        <span style={{ fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-sans)' }}>
                          {p.name}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--ink-3)', fontFamily: 'var(--font-sans)' }}>
                          {p.originator ? `by ${shortAddr(p.originator)} · ` : ''}{p.cycleDays}-day cycle
                        </span>
                      </div>
                    </td>
                    <td className="r">{fmtMoney(p.value)}</td>
                    <td className="r">
                      <div style={{ display: 'grid' }}>
                        <span style={{ color: 'var(--ink)' }}>{p.seniorPrice.toFixed(4)}</span>
                        <span style={{ fontSize: 12, color: safeColor }}>{safeChg}</span>
                      </div>
                    </td>
                    <td className="r">
                      <div style={{ display: 'grid' }}>
                        <span style={{ color: 'var(--ink)' }}>{p.juniorPrice.toFixed(4)}</span>
                        <span style={{ fontSize: 12, color: riskColor }}>{riskChg}</span>
                      </div>
                    </td>
                    <td>{invSummary}</td>
                    <td>Date to be set</td>
                    <td>
                      <span className={`au-chip ${isOpen ? 'positive' : 'warning'}`}>
                        {isOpen ? 'Taking requests' : 'Paused'}
                      </span>
                    </td>
                    <td className="r">
                      <Link
                        href={`/move?pool=${encodeURIComponent(p.address)}`}
                        onClick={() => setSelectedPoolAddress(p.address)}
                        className={`au-btn ${isOpen ? 'primary' : 'secondary'} sm`}
                      >
                        Invest
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="au-banner">
        <IconInfo />
        <span>
          <b>How rounds work:</b> you don’t pick a round. Send a request any time, and it joins the pool when our team closes the current round. Share prices are set at that moment.
        </span>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
        Test network with test USDT. Live figures from Stellar Testnet pools.
      </p>
    </InvestorShell>
  );
}
