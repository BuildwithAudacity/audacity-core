'use client';

import { useEffect, useState } from 'react';
import {
  IconArrowRight,
  IconCheck,
  IconCheckCircle,
  IconExternal,
  errorMessage,
  explorerTxUrl,
  fmtMoney,
  fromUnits,
  getReceivablesApiUrl,
  performAction,
  toNum,
  txStageButtonLabel,
  useTxProgress,
  useWallet,
} from '@audacity/ui';
import { AdminShell } from './admin-shell.tsx';
import { useAdmin } from './admin-context.tsx';

export function AdmRoundView() {
  const wallet = useWallet();
  const tx = useTxProgress();
  const { selectedPool, requests, epochs, refresh, silentRefresh } = useAdmin();

  const [stage, setStage] = useState<number>(-1); // -1 idle, 0..5 closing, 99 done
  const [closedRound, setClosedRound] = useState<number | null>(null);
  const [txHash, setTxHash] = useState('');
  const [txErr, setTxErr] = useState('');

  // Live background poll every 10s while idle so incoming deposit/cash-out requests appear automatically
  useEffect(() => {
    if (stage >= 0 && stage < 99) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      silentRefresh();
    }, 10_000);
    return () => clearInterval(timer);
  }, [stage, silentRefresh]);

  const latestEpoch = epochs[0] ?? selectedPool?.lastEpoch ?? null;
  const nextRound = (latestEpoch ? toNum(latestEpoch.epoch, 0) : 0) + 1;

  const pending = requests.filter((r) => r.status === 'pending' || r.status === 'partial');
  const pendingDeposits = pending.filter((r) => r.kind === 'deposit');
  const pendingWithdraws = pending.filter((r) => r.kind !== 'deposit');
  const depSum = pendingDeposits.reduce((s, r) => s + fromUnits(r.amount), 0);
  const wdSharesSum = pendingWithdraws.reduce(
    (s, r) => s + Math.max(0, fromUnits(r.amount) - fromUnits(r.filled)),
    0,
  );

  const steps = [
    ['Add what invoices earned', 'Income from invoices repaid or due this round'],
    ['Write down unpaid invoices', 'Losses go to the riskier share first'],
    ['Add the safe share’s return', 'Paid before the riskier share'],
    ['Set new share prices', 'Safe and riskier'],
    [
      'Let waiting investments in',
      `${pendingDeposits.length} request${pendingDeposits.length === 1 ? '' : 's'} · ${fmtMoney(depSum)} USDT`,
    ],
    [
      'Pay cash-outs from free money',
      `${pendingWithdraws.length} request${pendingWithdraws.length === 1 ? '' : 's'} · ${fmtMoney(wdSharesSum, 2)} shares, oldest first`,
    ],
  ];

  async function handleCloseRound() {
    if (!selectedPool) return;
    const roundToClose = nextRound;
    setTxErr('');
    setStage(0);
    try {
      const source = wallet.address ?? await wallet.connect();
      setStage(2);
      const res = await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: selectedPool.address,
        method: 'close_epoch',
        args: [],
        sign: wallet.sign,
      });
      setClosedRound(roundToClose);
      setTxHash(res.hash ?? '');
      setStage(99);
      refresh();
    } catch (e) {
      setTxErr(errorMessage(e));
      setStage(-1);
    }
  }

  return (
    <AdminShell active="round">
      <div style={{ display: 'grid', gap: 6, maxWidth: 720 }}>
        <h1 className="au-h1">Close the round</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          Closing a round counts what the pool earned, sets the new share prices, then lets waiting investments in and pays cash-outs. It always runs in this order.
        </p>
      </div>

      {txErr && (
        <div className="au-banner negative">
          <span>{txErr}</span>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <div className="au-card" style={{ flex: '2 1 520px', minWidth: 0, display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2 className="au-h2">Round {nextRound}</h2>
            <span className={`au-chip ${stage === 99 ? 'positive' : 'brand'}`}>
              {stage === -1 ? 'Ready to close' : stage === 99 ? 'Closed' : txStageButtonLabel(tx?.stage, 'Closing…')}
            </span>
          </div>

          <div className="au-tx">
            {steps.map(([title, desc], i) => {
              const cls = stage > i || stage === 99 ? 'done' : stage === i ? 'now' : '';
              return (
                <div key={title} className={`row ${cls}`}>
                  <span className="dot">
                    <IconCheck />
                  </span>
                  <div>
                    <div className="t">{title}</div>
                    <div className="d">{desc}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {stage === -1 && (
            <button
              type="button"
              className="au-btn brand"
              style={{ justifySelf: 'start' }}
              disabled={!selectedPool}
              onClick={() => void handleCloseRound()}
            >
              Close round {nextRound}{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </button>
          )}

          {stage === 99 && (
            <div className="au-banner positive" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
                <IconCheckCircle />
                <span>
                  Round {closedRound ?? nextRound} closed on {selectedPool?.name}. Updated share prices will appear once indexed.
                </span>
              </span>
              {txHash && (
                <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer" className="au-btn ghost sm">
                  Stellar Explorer <IconExternal size="s14" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="au-card" style={{ flex: '1 1 360px', display: 'grid', gap: 12, minWidth: 0 }}>
          <h2 className="au-h2">Requests waiting</h2>
          <table className="au-table">
            <thead>
              <tr>
                <th>Request</th>
                <th>Share</th>
                <th className="r">Amount</th>
              </tr>
            </thead>
            <tbody>
              {pending.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '20px 12px' }}>
                    No requests waiting in this pool.
                  </td>
                </tr>
              ) : (
                pending.map((r) => {
                  const isDep = r.kind === 'deposit';
                  const rem = isDep ? fromUnits(r.amount) : Math.max(0, fromUnits(r.amount) - fromUnits(r.filled));
                  return (
                    <tr key={r.id}>
                      <td className="key">
                        {isDep ? 'Invest' : r.status === 'partial' ? 'Cash out (partial)' : 'Cash out'}
                      </td>
                      <td>{r.tranche === 'Senior' ? 'Safe' : 'Riskier'}</td>
                      <td className="r">{fmtMoney(rem)} {isDep ? 'USDT' : 'shares'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
            Cash-outs are paid from money the pool has free, oldest first. Anything not covered waits for the next round.
          </p>
        </div>
      </div>
    </AdminShell>
  );
}
