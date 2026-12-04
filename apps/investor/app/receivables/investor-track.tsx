'use client';

import { useMemo, useState } from 'react';
import {
  fmtCompact,
  fmtMoney,
  fromUnits,
  humanCustomerLabel,
  invoiceStatusMeta,
  isInvoiceInWindow,
  shortAddr,
  toNum,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';

export function InvestorTrackView() {
  const { invoices, pools, health } = useInvestor();
  const [period, setPeriod] = useState<0 | 1 | 2>(0); // 0 = All time, 1 = 90 days, 2 = 30 days
  const [showAll, setShowAll] = useState(false);

  const days = period === 0 ? null : period === 1 ? 90 : 30;
  const chainLedger = health?.chainLedger ?? null;

  const poolNameByAddress = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pools) map.set(p.address, p.name);
    return map;
  }, [pools]);

  const fundedInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.status !== 'Registered' &&
          i.status !== 'Rejected' &&
          isInvoiceInWindow(i, 'funded', days, chainLedger),
      ),
    [invoices, days, chainLedger],
  );

  const repaidInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.status === 'Repaid' &&
          isInvoiceInWindow(i, 'repaid', days, chainLedger),
      ),
    [invoices, days, chainLedger],
  );

  const lateCount = invoices.filter((i) => i.status === 'Late').length;
  const defaultedInvoices = invoices.filter((i) => i.status === 'Defaulted');
  const recoveredTotal = defaultedInvoices.reduce((s, i) => s + fromUnits(i.repaid), 0);

  const paidOutTotal = fundedInvoices.reduce((s, i) => s + fromUnits(i.advance), 0);
  const paidBackTotal = repaidInvoices.reduce((s, i) => s + fromUnits(i.repaid), 0);

  // Aggregate by originator / partner
  const partnerRows = useMemo(() => {
    const map = new Map<
      string,
      { partner: string; funded: number; repaid: number; late: number; defaulted: number; paidOut: number }
    >();
    for (const inv of invoices) {
      const key = inv.originator || 'unknown';
      const cur = map.get(key) ?? {
        partner: shortAddr(key),
        funded: 0,
        repaid: 0,
        late: 0,
        defaulted: 0,
        paidOut: 0,
      };
      if (inv.status !== 'Registered' && inv.status !== 'Rejected') {
        cur.funded += 1;
        cur.paidOut += fromUnits(inv.advance);
      }
      if (inv.status === 'Repaid') cur.repaid += 1;
      if (inv.status === 'Late') cur.late += 1;
      if (inv.status === 'Defaulted') cur.defaulted += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.paidOut - a.paidOut);
  }, [invoices]);

  // Newest invoices first
  const sortedInvoices = useMemo(
    () => [...invoices].sort((a, b) => toNum(b.id, 0) - toNum(a.id, 0)),
    [invoices],
  );
  const visibleInvoices = showAll ? sortedInvoices : sortedInvoices.slice(0, 10);

  return (
    <InvestorShell active="track">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 8, maxWidth: 640 }}>
          <h1 className="au-h1">Track record</h1>
          <p style={{ margin: 0, color: 'var(--ink-2)' }}>
            Every advance and repayment across all pools, straight from the blockchain. Late and unpaid invoices are shown too.
          </p>
        </div>
        <div className="au-seg">
          <button type="button" className={period === 0 ? 'on' : ''} onClick={() => setPeriod(0)}>
            All time
          </button>
          <button type="button" className={period === 1 ? 'on' : ''} onClick={() => setPeriod(1)}>
            90 days
          </button>
          <button type="button" className={period === 2 ? 'on' : ''} onClick={() => setPeriod(2)}>
            30 days
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <div className="au-card au-stat">
          <span className="au-label brand">Paid out to carriers</span>
          <div className="v lg">{fmtCompact(paidOutTotal)}</div>
          <span className="sub">USDT, across {fundedInvoices.length} invoice{fundedInvoices.length === 1 ? '' : 's'}</span>
        </div>
        <div className="au-card au-stat">
          <span className="au-label positive" style={{ color: 'var(--ink-3)' }}>Paid back</span>
          <div className="v lg">{fmtCompact(paidBackTotal)}</div>
          <span className="sub">USDT, {repaidInvoices.length} invoice{repaidInvoices.length === 1 ? '' : 's'} repaid</span>
        </div>
        <div className="au-card au-stat">
          <span className="au-label plain">Late</span>
          <div className="v lg">{lateCount}</div>
          <span className="sub">Over 30 days past due</span>
        </div>
        <div className="au-card au-stat">
          <span className="au-label plain">Not repaid</span>
          <div className="v lg">{defaultedInvoices.length}</div>
          <span className="sub">
            Written off{recoveredTotal > 0 ? `, ${fmtMoney(recoveredTotal, 0)} USDT recovered` : ''}
          </span>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">By partner</h2>
        <div className="au-scroll">
          <table className="au-table">
            <thead>
              <tr>
                <th>Partner</th>
                <th className="r">Invoices funded</th>
                <th className="r">Repaid</th>
                <th className="r">Late</th>
                <th className="r">Not repaid</th>
                <th className="r">Paid out (USDT)</th>
              </tr>
            </thead>
            <tbody>
              {partnerRows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                    Loading partner track record…
                  </td>
                </tr>
              ) : (
                partnerRows.map((row) => (
                  <tr key={row.partner}>
                    <td className="key">{row.partner}</td>
                    <td className="r">{row.funded}</td>
                    <td className="r">{row.repaid}</td>
                    <td className="r">{row.late}</td>
                    <td className="r">{row.defaulted}</td>
                    <td className="r">{fmtMoney(row.paidOut)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
            <h2 className="au-h2">Recent invoices</h2>
            {sortedInvoices.length > 0 && (
              <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
                Showing {visibleInvoices.length} of {sortedInvoices.length}
              </span>
            )}
          </div>
          {sortedInvoices.length > 10 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              style={{
                border: 0,
                background: 'none',
                padding: 0,
                color: '#0C52FF',
                textDecoration: 'underline',
                font: 'inherit',
                cursor: 'pointer',
              }}
            >
              {showAll ? 'Show fewer' : `See all ${sortedInvoices.length}`}
            </button>
          )}
        </div>
        <div className="au-scroll">
          <table className="au-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Pool</th>
                <th>Status</th>
                <th className="r">Invoice (USDT)</th>
                <th className="r">Paid out</th>
                <th className="r">Paid back</th>
              </tr>
            </thead>
            <tbody>
              {visibleInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                    Loading invoices…
                  </td>
                </tr>
              ) : (
                visibleInvoices.map((inv) => {
                  const st = invoiceStatusMeta(inv.status);
                  const invNum = inv.invoice_number || `INV-${inv.id}`;
                  const poolLabel = poolNameByAddress.get(inv.pool) ?? shortAddr(inv.pool);
                  return (
                    <tr key={String(inv.id)}>
                      <td className="key">{invNum}</td>
                      <td>{humanCustomerLabel(inv.shipper_id)}</td>
                      <td>{poolLabel}</td>
                      <td>
                        <span className={`au-chip ${st.chip}`}>{st.label}</span>
                      </td>
                      <td className="r">{fmtMoney(fromUnits(inv.face_value))}</td>
                      <td className="r">{fmtMoney(fromUnits(inv.advance))}</td>
                      <td className="r">{fmtMoney(fromUnits(inv.repaid))}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
        Test network figures. Customer names are hidden to protect them.
      </p>
    </InvestorShell>
  );
}
