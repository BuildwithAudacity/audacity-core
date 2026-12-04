'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  AUDACITY_MARK_DARK,
  IconClose,
  IconCopy,
  IconDownload,
  IconExternal,
  IconReceipt,
  authedApiJson,
  errorMessage,
  explorerContractUrl,
  fmtMoney,
  formatDateShort,
  formatDateTimeShort,
  fromUnits,
  getReceivablesApiUrl,
  ledgerToMs,
  openPrintableReceipt,
  performAction,
  shortAddr,
  toNum,
  txStageButtonLabel,
  useTxProgress,
  useWallet,
  type ApiRequest,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';

export function InvestorActivityView() {
  const wallet = useWallet();
  const tx = useTxProgress();
  const {
    selectedPool,
    assetSymbol,
    activeWallet,
    requests,
    epochs,
    vaults,
    health,
    safeShares,
    riskShares,
    safeValue,
    riskValue,
    refresh,
  } = useInvestor();

  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelledIds, setCancelledIds] = useState<Record<string, boolean>>({});
  const [lastCancelled, setLastCancelled] = useState<{ amount: number; kind: 'deposit' | 'withdraw' } | null>(null);
  const [cancelError, setCancelError] = useState('');
  const [openRec, setOpenRec] = useState<ApiRequest | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const chainLedger = health?.chainLedger ?? null;
  const seniorVault = vaults.find((v) => v.tranche === 'Senior');
  const juniorVault = vaults.find((v) => v.tranche === 'Junior');

  const pendingRequests = requests.filter(
    (r) => (r.status === 'pending' || r.status === 'partial') && !cancelledIds[r.id],
  );
  const pastRequests = requests.filter(
    (r) => (r.status !== 'pending' && r.status !== 'partial') || cancelledIds[r.id],
  );

  async function handleCancel(req: ApiRequest) {
    if (!selectedPool || req.status !== 'pending') return;
    setCancellingId(req.id);
    setCancelError('');
    try {
      const source = wallet.address ?? await wallet.connect();
      const apiUrl = getReceivablesApiUrl();
      await performAction({
        apiUrl,
        source,
        contract: selectedPool.address,
        method: 'cancel_request',
        args: [{ type: 'u64', value: req.id }],
        sign: wallet.sign,
      });
      await authedApiJson('/requests/cancel', wallet, {
        method: 'POST',
        body: JSON.stringify({ id: req.id, pool: selectedPool.address, wallet: source }),
      }).catch(() => {});
      setLastCancelled({
        amount: fromUnits(req.amount),
        kind: req.kind === 'withdraw' ? 'withdraw' : 'deposit',
      });
      setCancelledIds((prev) => ({ ...prev, [req.id]: true }));
      refresh();
    } catch (e) {
      setCancelError(errorMessage(e));
    } finally {
      setCancellingId(null);
    }
  }

  function formatRequestDate(dayLedger: string | number): string {
    const ms = ledgerToMs(dayLedger, chainLedger);
    if (ms) return formatDateShort(ms);
    return `Ledger ${dayLedger}`;
  }

  function formatRequestDateTime(dayLedger: string | number): string {
    const ms = ledgerToMs(dayLedger, chainLedger);
    if (ms) return formatDateTimeShort(ms);
    return `Ledger ${dayLedger}`;
  }

  function copyReceiptRef(text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  }

  const seniorPrice = selectedPool?.seniorPrice ?? 1;
  const juniorPrice = selectedPool?.juniorPrice ?? 1;

  const recSharePrice = openRec
    ? (openRec.tranche === 'Senior' ? seniorPrice : juniorPrice)
    : 1;
  const recAmount = openRec ? fromUnits(openRec.amount) : 0;
  const recFilled = openRec ? fromUnits(openRec.filled) : 0;
  const recStatus = openRec
    ? (cancelledIds[openRec.id] || openRec.status === 'cancelled'
      ? { label: 'Cancelled', chip: '' }
      : { label: 'Done', chip: 'positive' })
    : { label: 'Done', chip: 'positive' };
  const recVault = openRec?.tranche === 'Senior' ? seniorVault : juniorVault;
  const recExplorer = recVault
    ? explorerContractUrl(recVault.address)
    : selectedPool
      ? explorerContractUrl(selectedPool.address)
      : '#';

  return (
    <InvestorShell active="activity">
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="au-label freight">{selectedPool?.name ?? 'Loading pool…'}</span>
        <h1 className="au-h1">Activity</h1>
      </div>

      {/* Waiting for the round to close */}
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
          <h2 className="au-h2">Waiting for the round to close</h2>
          <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
            Requests are handled together when our team closes the round.
          </span>
        </div>

        {cancelError && (
          <div className="au-banner negative">
            <span>{cancelError}</span>
          </div>
        )}

        {pendingRequests.length > 0 ? (
          <div className="au-scroll">
            <table className="au-table">
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>Request</th>
                  <th>Share</th>
                  <th className="r">Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pendingRequests.map((r) => {
                  const totalAmt = fromUnits(r.amount);
                  const filledAmt = fromUnits(r.filled);
                  const remainingAmt = Math.max(0, totalAmt - filledAmt);
                  const isPartial = r.status === 'partial';
                  const amountText = r.kind === 'deposit'
                    ? `${fmtMoney(totalAmt)} ${assetSymbol}`
                    : isPartial
                      ? `${fmtMoney(remainingAmt)} of ${fmtMoney(totalAmt)} shares`
                      : `${fmtMoney(totalAmt)} shares`;
                  return (
                    <tr key={r.id}>
                      <td className="key">{formatRequestDate(r.day)}</td>
                      <td>{r.kind === 'deposit' ? 'Invest' : 'Cash out'}</td>
                      <td>{r.tranche === 'Senior' ? 'Safe share' : 'Riskier share'}</td>
                      <td className="r">{amountText}</td>
                      <td>
                        <span className={`au-chip ${isPartial ? 'warning' : 'brand'}`}>
                          {isPartial ? 'Partial' : 'Waiting'}
                        </span>
                      </td>
                      <td className="r">
                        {isPartial ? (
                          <span style={{ fontSize: 12, color: 'var(--ink-3)' }} title="Partially filled cash-outs carry over to the next round">
                            Carries over
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="au-btn ghost sm"
                            disabled={cancellingId === r.id}
                            onClick={() => void handleCancel(r)}
                          >
                            {cancellingId === r.id ? txStageButtonLabel(tx?.stage, 'Cancelling…') : 'Cancel'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="au-empty" style={{ padding: 32 }}>
            <div style={{ fontWeight: 600 }}>Nothing waiting</div>
            <p>
              {lastCancelled
                ? (lastCancelled.kind === 'deposit'
                  ? `Your request was cancelled and the ${fmtMoney(lastCancelled.amount)} ${assetSymbol} is back in your wallet.`
                  : `Your cash-out request was cancelled and your ${fmtMoney(lastCancelled.amount)} shares are unlocked.`)
                : 'No pending investment or cash-out requests in this pool right now.'}
            </p>
            <Link href="/move" className="au-btn primary sm">Invest or cash out</Link>
          </div>
        )}
      </div>

      {/* Your shares */}
      <div style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">Your shares</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          <div className="au-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Safe share</span>
              <span className="data" style={{ color: 'var(--ink-3)' }}>
                {fmtMoney(safeShares, 0)} shares
              </span>
            </div>
            <div className="au-stat">
              <div className="v md">
                {fmtMoney(safeValue)}{' '}
                <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{assetSymbol}</span>
              </div>
            </div>
            <a
              href={seniorVault ? explorerContractUrl(seniorVault.address) : (selectedPool ? explorerContractUrl(selectedPool.address) : '#')}
              target="_blank"
              rel="noreferrer"
              title="Balance is read from the share vault contract's balance method on Stellar Testnet"
              style={{ fontSize: 13, display: 'inline-flex', gap: 6, alignItems: 'center', width: 'max-content' }}
            >
              View on the blockchain <IconExternal size="s14" />
            </a>
          </div>

          <div className="au-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Riskier share</span>
              <span className="data" style={{ color: 'var(--ink-3)' }}>
                {fmtMoney(riskShares, 0)} shares
              </span>
            </div>
            <div className="au-stat">
              <div className="v md">
                {fmtMoney(riskValue)}{' '}
                <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{assetSymbol}</span>
              </div>
            </div>
            <a
              href={juniorVault ? explorerContractUrl(juniorVault.address) : (selectedPool ? explorerContractUrl(selectedPool.address) : '#')}
              target="_blank"
              rel="noreferrer"
              title="Balance is read from the share vault contract's balance method on Stellar Testnet"
              style={{ fontSize: 13, display: 'inline-flex', gap: 6, alignItems: 'center', width: 'max-content' }}
            >
              View on the blockchain <IconExternal size="s14" />
            </a>
          </div>
        </div>
      </div>

      {/* Past requests */}
      <div style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">Past requests</h2>
        <div className="au-scroll">
          <table className="au-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Request</th>
                <th>Share</th>
                <th className="r">Requested</th>
                <th>Result</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pastRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                    No past requests yet in this pool.
                  </td>
                </tr>
              ) : (
                pastRequests.map((r) => {
                  const isCancelled = cancelledIds[r.id] || r.status === 'cancelled';
                  const amt = fromUnits(r.amount);
                  const filled = fromUnits(r.filled);
                  const estPrice = r.tranche === 'Senior' ? seniorPrice : juniorPrice;
                  const reqText = r.kind === 'deposit'
                    ? `${fmtMoney(amt)} ${assetSymbol}`
                    : `${fmtMoney(amt)} shares`;
                  const gotText = isCancelled
                    ? (r.kind === 'deposit' ? 'Returned to wallet' : 'Shares unlocked')
                    : r.kind === 'deposit'
                      ? `${fmtMoney(filled > 0 ? filled : amt / (estPrice || 1), 0)} shares`
                      : `${fmtMoney(filled > 0 ? filled : amt)} shares burned`;
                  return (
                    <tr key={r.id}>
                      <td className="key">{formatRequestDate(r.day)}</td>
                      <td>{r.kind === 'deposit' ? 'Invested' : 'Cashed out'}</td>
                      <td>{r.tranche === 'Senior' ? 'Safe share' : 'Riskier share'}</td>
                      <td className="r">{reqText}</td>
                      <td>{gotText}</td>
                      <td>
                        <span className={`au-chip ${isCancelled ? '' : 'positive'}`}>
                          {isCancelled ? 'Cancelled' : 'Done'}
                        </span>
                      </td>
                      <td className="r">
                        <button
                          type="button"
                          className="au-btn ghost sm"
                          onClick={() => setOpenRec(r)}
                        >
                          <IconReceipt size="s14" /> Receipt
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Round history */}
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
          <h2 className="au-h2">Round history</h2>
          <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
            Share prices are set at the end of each round.
          </span>
        </div>
        <div className="au-scroll">
          <table className="au-table">
            <thead>
              <tr>
                <th>Round</th>
                <th>Closed</th>
                <th className="r">Pool value ({assetSymbol})</th>
                <th className="r">Safe share price</th>
                <th className="r">Riskier share price</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {epochs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                    No rounds closed yet for this pool.
                  </td>
                </tr>
              ) : (
                epochs.map((ep, idx) => {
                  const epNum = toNum(ep.epoch, 0);
                  const sp = fromUnits(ep.senior_price);
                  const jp = fromUnits(ep.junior_price);
                  const prev = epochs[idx + 1];
                  const prevJp = prev ? fromUnits(prev.junior_price) : 1;
                  let note = '';
                  if (epNum === 1) note = 'Pool opened';
                  else if (prev && jp < prevJp * 0.9) note = 'Write-down absorbed by riskier share';
                  return (
                    <tr key={String(ep.epoch)}>
                      <td className="key">Round {epNum}</td>
                      <td>{ep.day ? formatRequestDate(ep.day) : '—'}</td>
                      <td className="r">{fmtMoney(fromUnits(ep.pool_value))}</td>
                      <td className="r">{sp.toFixed(4)}</td>
                      <td className="r">{jp.toFixed(4)}</td>
                      <td style={{ color: 'var(--ink-3)' }}>{note}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
        Test network with test USDT. Share balances are verified directly on the Soroban vault contracts.
      </p>

      {/* Receipt modal */}
      {openRec && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(12,13,15,.45)',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            zIndex: 50,
          }}
          onClick={() => setOpenRec(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rec-title"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 480,
              maxHeight: 'calc(100vh - 48px)',
              overflow: 'auto',
              background: 'var(--surface-0)',
              borderRadius: 8,
              boxShadow: 'var(--shadow-pop)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid var(--line)' }}>
              <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', fontWeight: 600 }}>
                <img src={AUDACITY_MARK_DARK} alt="" style={{ height: 20 }} />
                Receipt
              </span>
              <button
                type="button"
                className="au-iconbtn"
                onClick={() => setOpenRec(null)}
                aria-label="Close receipt"
                style={{ cursor: 'pointer' }}
              >
                <IconClose />
              </button>
            </div>

            <div style={{ padding: '28px 24px', display: 'grid', gap: 24 }}>
              <div style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
                <span className={`au-chip ${recStatus.chip}`}>{recStatus.label}</span>
                <div className="au-stat">
                  <span id="rec-title" className="au-label">
                    {openRec.kind === 'deposit' ? 'You invested' : 'You cashed out'}
                  </span>
                  <div className="v lg">
                    {fmtMoney(recAmount)}
                    <small>{openRec.kind === 'deposit' ? assetSymbol : 'shares'}</small>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid' }}>
                <div className="au-kv">
                  <span>Pool</span>
                  <span>{selectedPool?.name ?? '—'}</span>
                </div>
                <div className="au-kv">
                  <span>Share</span>
                  <span>{openRec.tranche === 'Senior' ? 'Safe share' : 'Riskier share'}</span>
                </div>
                <div className="au-kv">
                  <span>Current share price</span>
                  <span>{recSharePrice.toFixed(4)} {assetSymbol}</span>
                </div>
                <div className="au-kv">
                  <span>{openRec.kind === 'deposit' ? 'Shares received' : 'Shares redeemed'}</span>
                  <span>
                    {recStatus.label === 'Cancelled'
                      ? '0 (cancelled)'
                      : openRec.kind === 'deposit'
                        ? `${fmtMoney(recFilled > 0 ? recFilled : recAmount / (recSharePrice || 1), 0)} shares`
                        : `${fmtMoney(recFilled > 0 ? recFilled : recAmount)} shares`}
                  </span>
                </div>
                <div className="au-kv">
                  <span>Request sent</span>
                  <span>{formatRequestDateTime(openRec.day)}</span>
                </div>
                <div className="au-kv">
                  <span>Ledger</span>
                  <span className="data">#{openRec.day}</span>
                </div>
                <div className="au-kv">
                  <span>From wallet</span>
                  <span className="data">{shortAddr(activeWallet)}</span>
                </div>
                <div className="au-kv" style={{ borderBottom: 0 }}>
                  <span>Receipt number</span>
                  <span className="data">RCPT-{String(openRec.id).padStart(6, '0')}</span>
                </div>
              </div>

              <div className="au-card quiet" style={{ display: 'grid', gap: 8, padding: 16 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Blockchain record</span>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <span className="data" style={{ color: 'var(--ink)' }}>
                    {shortAddr(recVault?.address ?? selectedPool?.address)}
                  </span>
                  <button
                    type="button"
                    className="au-btn ghost sm"
                    aria-label="Copy contract ID"
                    onClick={() => copyReceiptRef(recVault?.address ?? selectedPool?.address ?? '')}
                  >
                    <IconCopy size="s14" /> {copiedId ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <a
                  href={recExplorer}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 13, display: 'inline-flex', gap: 6, alignItems: 'center', width: 'max-content' }}
                >
                  View on the blockchain <IconExternal size="s14" />
                </a>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', padding: '16px 24px', borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
              <button type="button" className="au-btn secondary sm" onClick={() => setOpenRec(null)}>
                Close
              </button>
              <button
                type="button"
                className="au-btn primary sm"
                onClick={() => openPrintableReceipt({
                  id: `RCPT-${String(openRec.id).padStart(6, '0')}`,
                  title: openRec.kind === 'deposit' ? 'Investment request' : 'Cash-out request',
                  dateLabel: formatRequestDateTime(openRec.day),
                  poolName: selectedPool?.name ?? 'Freight Pool I',
                  shareLabel: openRec.tranche === 'Senior' ? 'Safe share' : 'Riskier share',
                  amountLabel: `${fmtMoney(recAmount)} ${openRec.kind === 'deposit' ? assetSymbol : 'shares'}`,
                  statusLabel: openRec.status,
                  wallet: activeWallet,
                  txHash: recVault?.address ?? selectedPool?.address,
                  note: `Ledger #${openRec.day} · ${openRec.kind === 'deposit' ? 'Shares received' : 'Shares redeemed'}: ${fmtMoney(recFilled > 0 ? recFilled : (openRec.kind === 'deposit' ? recAmount / (recSharePrice || 1) : recAmount), openRec.kind === 'deposit' ? 0 : 2)}`,
                })}
              >
                <IconDownload size="s14" /> Download / Print PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </InvestorShell>
  );
}
