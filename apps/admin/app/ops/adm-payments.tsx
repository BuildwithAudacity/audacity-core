'use client';

import { useEffect, useState } from 'react';
import {
  IconArrowRight,
  IconExternal,
  errorMessage,
  explorerTxUrl,
  fmtMoney,
  formatDateShort,
  fromUnits,
  getReceivablesApiUrl,
  humanCustomerLabel,
  performAction,
  toNum,
  toSmallestUnits,
  txStageButtonLabel,
  unixToMs,
  useTxProgress,
  useWallet,
} from '@audacity/ui';
import { AdminShell } from './admin-shell.tsx';
import { useAdmin } from './admin-context.tsx';

export function AdmPaymentsView() {
  const wallet = useWallet();
  const tx = useTxProgress();
  const { invoices, selectedPool, fxRate, refresh } = useAdmin();

  const dueAndLate = invoices
    .filter((i) => (!selectedPool || i.pool === selectedPool.address) && (i.status === 'Funded' || i.status === 'Late' || i.status === 'Defaulted'))
    .sort((a, b) => toNum(a.due_date, 0) - toNum(b.due_date, 0));

  const [payInvId, setPayInvId] = useState('');
  const [ngn, setNgn] = useState(30_200_000);
  const [ngnRaw, setNgnRaw] = useState('30,200,000');
  const [rate, setRate] = useState(fxRate);
  const [rateRaw, setRateRaw] = useState(fmtMoney(fxRate));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(false);
  const [lastTxHash, setLastTxHash] = useState('');
  const [txErr, setTxErr] = useState('');

  useEffect(() => {
    setRate(fxRate);
    setRateRaw(fmtMoney(fxRate));
  }, [fxRate]);

  useEffect(() => {
    if (!payInvId && dueAndLate.length > 0) {
      setPayInvId(String(dueAndLate[0].id));
    }
  }, [payInvId, dueAndLate]);

  const payInvoice = dueAndLate.find((i) => String(i.id) === payInvId) ?? dueAndLate[0] ?? null;
  const usdtToPost = rate > 0 ? ngn / rate : 0;
  const nowMs = Date.now();

  async function handleStatusAction(inv: typeof dueAndLate[number], method: 'mark_late' | 'mark_default') {
    setBusyId(String(inv.id));
    setTxErr('');
    try {
      const source = wallet.address ?? await wallet.connect();
      const res = await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: inv.pool,
        method,
        args: [{ type: 'u64', value: String(inv.id) }],
        sign: wallet.sign,
      });
      setLastTxHash(res.hash ?? '');
      refresh();
    } catch (e) {
      setTxErr(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handlePostPayment() {
    if (!payInvoice || usdtToPost <= 0) return;
    setPosting(true);
    setTxErr('');
    try {
      const source = wallet.address ?? await wallet.connect();
      const units = toSmallestUnits(usdtToPost.toFixed(7));
      if (!units) throw new Error('Invalid USDT amount');
      const method = payInvoice.status === 'Defaulted' ? 'post_recovery' : 'post_repayment';
      const res = await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: payInvoice.pool,
        method,
        args: [
          { type: 'u64', value: String(payInvoice.id) },
          { type: 'i128', value: units },
          { type: 'string', value: payInvoice.status === 'Defaulted' ? 'ops-recovery' : 'ops-posted' },
        ],
        sign: wallet.sign,
      });
      setLastTxHash(res.hash ?? '');
      setPosted(true);
      refresh();
    } catch (e) {
      setTxErr(errorMessage(e));
    } finally {
      setPosting(false);
    }
  }

  return (
    <AdminShell active="payments" maxWidth={1200}>
      <div style={{ display: 'grid', gap: 6, maxWidth: 720 }}>
        <h1 className="au-h1">Payments</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          Customers pay invoices in naira into the collection account. Convert it to USDT and post it here; the pool is paid back first, then fees, then the partner.
        </p>
      </div>

      {txErr && (
        <div className="au-banner negative">
          <span>{txErr}</span>
        </div>
      )}

      {lastTxHash && !posted && (
        <div className="au-banner positive" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>Transaction confirmed on Stellar Testnet.</span>
          <a href={explorerTxUrl(lastTxHash)} target="_blank" rel="noreferrer" className="au-btn ghost sm">
            Stellar Explorer <IconExternal size="s14" />
          </a>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <div className="au-card" style={{ flex: '2.3 1 660px', minWidth: 0, display: 'grid', gap: 16 }}>
          <h2 className="au-h2">Due and late</h2>
          <div className="au-scroll" style={{ border: 0 }}>
            <table className="au-table" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th style={{ padding: '10px 10px' }}>Invoice</th>
                  <th style={{ padding: '10px 10px' }}>Customer</th>
                  <th className="r" style={{ padding: '10px 10px' }}>Owed</th>
                  <th style={{ padding: '10px 10px' }}>Due</th>
                  <th style={{ padding: '10px 10px' }}>Status</th>
                  <th style={{ padding: '10px 10px' }} />
                </tr>
              </thead>
              <tbody>
                {dueAndLate.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                      No active or late invoices to collect.
                    </td>
                  </tr>
                ) : (
                  dueAndLate.slice(0, 12).map((inv) => {
                    const dueMs = unixToMs(inv.due_date);
                    const diffDays = dueMs ? Math.round((dueMs - nowMs) / 86_400_000) : 0;
                    const faceNaira = toNum(inv.face_value_local, 0) || fromUnits(inv.face_value) * fxRate;
                    const repaidNaira = fromUnits(inv.repaid) * fxRate;
                    const owed = Math.max(0, faceNaira - repaidNaira);
                    const invNum = inv.invoice_number || `INV-${inv.id}`;
                    const canMarkLate = inv.status === 'Funded' && diffDays < 0;
                    const canMarkDefault = inv.status === 'Late';
                    return (
                      <tr key={String(inv.id)}>
                        <td className="key" style={{ whiteSpace: 'nowrap', padding: '12px 10px' }}>{invNum}</td>
                        <td style={{ whiteSpace: 'nowrap', padding: '12px 10px' }}>{humanCustomerLabel(inv.shipper_id)}</td>
                        <td className="r" style={{ whiteSpace: 'nowrap', padding: '12px 10px' }}>₦{fmtMoney(owed, 0)}</td>
                        <td style={{ whiteSpace: 'nowrap', padding: '12px 10px' }}>{formatDateShort(dueMs)}</td>
                        <td style={{ whiteSpace: 'nowrap', padding: '12px 10px' }}>
                          {inv.status === 'Defaulted' ? (
                            <span className="au-chip negative">Not repaid</span>
                          ) : inv.status === 'Late' ? (
                            <span className="au-chip warning">Late</span>
                          ) : diffDays < 0 ? (
                            <span className="au-chip">{Math.abs(diffDays)}d overdue</span>
                          ) : (
                            <span className="au-chip">In {diffDays}d</span>
                          )}
                        </td>
                        <td className="r" style={{ whiteSpace: 'nowrap', padding: '12px 10px' }}>
                          {canMarkLate && (
                            <button
                              type="button"
                              className="au-btn secondary sm"
                              disabled={busyId === String(inv.id)}
                              onClick={() => void handleStatusAction(inv, 'mark_late')}
                            >
                              {busyId === String(inv.id) ? txStageButtonLabel(tx?.stage, 'Working…') : 'Mark late'}
                            </button>
                          )}
                          {canMarkDefault && (
                            <button
                              type="button"
                              className="au-btn secondary sm"
                              style={{ color: 'var(--negative)', borderColor: 'var(--negative)' }}
                              disabled={busyId === String(inv.id)}
                              onClick={() => void handleStatusAction(inv, 'mark_default')}
                            >
                              {busyId === String(inv.id) ? txStageButtonLabel(tx?.stage, 'Working…') : 'Mark default'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
            An invoice can be marked late once it’s more than 30 days past due, or by hand when you know a customer won’t pay on time.
          </p>
        </div>

        <div className="au-card" style={{ flex: '1 1 320px', display: 'grid', gap: 16 }}>
          <h2 className="au-h2">Post a payment</h2>
          {!posted ? (
            <div style={{ display: 'grid', gap: 16 }}>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Invoice</span>
                <span className="au-input">
                  <select
                    value={payInvId}
                    onChange={(e) => setPayInvId(e.target.value)}
                    style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent' }}
                  >
                    {dueAndLate.map((inv) => (
                      <option key={String(inv.id)} value={String(inv.id)}>
                        {inv.invoice_number || `INV-${inv.id}`} · {humanCustomerLabel(inv.shipper_id)}
                      </option>
                    ))}
                  </select>
                </span>
              </label>

              <div className="au-field">
                <label htmlFor="ngn" className="au-label plain" style={{ color: 'var(--ink-2)' }}>
                  Naira received
                </label>
                <span className="au-input">
                  <span style={{ color: 'var(--ink-3)' }}>₦</span>
                  <input
                    id="ngn"
                    className="num"
                    value={ngnRaw}
                    onChange={(e) => {
                      const n = parseInt(e.target.value.replace(/[^0-9]/g, '') || '0', 10);
                      setNgn(n);
                      setNgnRaw(n.toLocaleString('en-US'));
                    }}
                    inputMode="numeric"
                  />
                </span>
              </div>

              <div className="au-field">
                <label htmlFor="rate" className="au-label plain" style={{ color: 'var(--ink-2)' }}>
                  Rate when converted (₦ per USDT)
                </label>
                <span className="au-input">
                  <input
                    id="rate"
                    className="num"
                    value={rateRaw}
                    onChange={(e) => {
                      const clean = e.target.value.replace(/[^0-9.]/g, '');
                      setRate(parseFloat(clean) || 0);
                      setRateRaw(clean);
                    }}
                    inputMode="decimal"
                  />
                </span>
              </div>

              <div className="au-card quiet" style={{ display: 'grid', gap: 4, padding: 16 }}>
                <div className="au-kv">
                  <span>USDT to post</span>
                  <span style={{ fontWeight: 600 }}>{fmtMoney(usdtToPost)}</span>
                </div>
                <div className="au-kv" style={{ borderBottom: 0 }}>
                  <span>Goes to the pool first</span>
                  <span>{fmtMoney(usdtToPost)}</span>
                </div>
              </div>

              <button
                type="button"
                className="au-btn brand"
                disabled={!payInvoice || usdtToPost <= 0 || posting}
                onClick={() => void handlePostPayment()}
              >
                {posting ? txStageButtonLabel(tx?.stage, 'Preparing…') : 'Post to the pool'}{' '}
                <span className="ic">
                  <IconArrowRight />
                </span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12, justifyItems: 'start' }}>
              <span className="au-chip positive">Posted</span>
              <div className="au-stat">
                <div className="v lg">
                  {fmtMoney(usdtToPost)}
                  <small>USDT</small>
                </div>
                <span className="sub">
                  Added to {selectedPool?.name ?? 'pool'} against {payInvoice?.invoice_number || `INV-${payInvoice?.id}`}.
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {lastTxHash && (
                  <a href={explorerTxUrl(lastTxHash)} target="_blank" rel="noreferrer" className="au-btn secondary sm">
                    View on Stellar Explorer <IconExternal size="s14" />
                  </a>
                )}
                <button type="button" className="au-btn ghost sm" onClick={() => setPosted(false)}>
                  Post another payment
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
