'use client';

import { useEffect, useState } from 'react';
import {
  IconCheck,
  errorMessage,
  formatDateShort,
  getReceivablesApiUrl,
  performAction,
  shortAddr,
  toNum,
  txStageButtonLabel,
  useTxProgress,
  useWallet,
} from '@audacity/ui';
import { AdminShell } from './admin-shell.tsx';
import { useAdmin } from './admin-context.tsx';

export function AdmWalletsView() {
  const wallet = useWallet();
  const tx = useTxProgress();
  const { selectedPool, kycRows, whitelistMap, refresh, silentRefresh } = useAdmin();

  // Live background poll every 10s so new KYC-passed wallets appear automatically during a demo
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      silentRefresh();
    }, 10_000);
    return () => clearInterval(timer);
  }, [silentRefresh]);

  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [manualAddr, setManualAddr] = useState('');
  const [busy, setBusy] = useState<'approve' | 'remove' | null>(null);
  const [txMsg, setTxMsg] = useState('');
  const [txErr, setTxErr] = useState('');

  const selectedWallets = Object.keys(selected).filter((w) => selected[w]);
  const count = selectedWallets.length;

  function toggleWallet(w: string, kycStatus: string) {
    if (kycStatus !== 'passed') return;
    setSelected((prev) => ({ ...prev, [w]: !prev[w] }));
  }

  async function applyAction(kind: 'approve' | 'remove', overrideWallets?: string[]) {
    const targets = overrideWallets ?? selectedWallets;
    if (!selectedPool || targets.length === 0) return;
    setBusy(kind);
    setTxErr('');
    setTxMsg('');
    try {
      const source = wallet.address ?? await wallet.connect();
      await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: selectedPool.address,
        method: kind === 'approve' ? 'whitelist' : 'unwhitelist',
        args: [{ type: 'address[]', value: targets.join(',') }],
        sign: wallet.sign,
      });
      if (!overrideWallets) setSelected({});
      else setManualAddr('');
      setTxMsg(
        kind === 'approve'
          ? `Approved ${targets.length} wallet${targets.length === 1 ? '' : 's'} on ${selectedPool.name}.`
          : `Removed ${targets.length} wallet${targets.length === 1 ? '' : 's'} from ${selectedPool.name}.`,
      );
      refresh();
    } catch (e) {
      setTxErr(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleManual(kind: 'approve' | 'remove') {
    const addr = manualAddr.trim();
    if (!/^G[A-Z2-7]{55}$/.test(addr)) {
      setTxErr('Enter a valid Stellar wallet address starting with G (56 characters).');
      return;
    }
    await applyAction(kind, [addr]);
  }

  return (
    <AdminShell active="wallets">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 6, maxWidth: 640 }}>
          <h1 className="au-h1">Investor wallets</h1>
          <p style={{ margin: 0, color: 'var(--ink-2)' }}>
            Only approved wallets can invest. Approve wallets whose identity check has passed.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="au-btn secondary"
            disabled={count === 0 || busy !== null}
            onClick={() => void applyAction('remove')}
          >
            {busy === 'remove' ? txStageButtonLabel(tx?.stage, 'Working…') : 'Remove selected'}
          </button>
          <button
            type="button"
            className="au-btn brand"
            disabled={count === 0 || busy !== null}
            onClick={() => void applyAction('approve')}
          >
            {busy === 'approve' ? txStageButtonLabel(tx?.stage, 'Working…') : `Approve selected · ${count}`}
          </button>
        </div>
      </div>

      {txErr && (
        <div className="au-banner negative">
          <span>{txErr}</span>
        </div>
      )}
      {txMsg && (
        <div className="au-banner positive">
          <span>{txMsg}</span>
        </div>
      )}

      <div className="au-scroll">
        <table className="au-table" style={{ minWidth: 820 }}>
          <thead>
            <tr>
              <th style={{ width: 40 }} />
              <th>Investor</th>
              <th>Wallet</th>
              <th>Identity check</th>
              <th>Approved to invest</th>
              <th>Requested</th>
            </tr>
          </thead>
          <tbody>
            {kycRows.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                  No KYC-verified wallets found yet.
                </td>
              </tr>
            ) : (
              kycRows.map((row, idx) => {
                const passed = row.status === 'passed';
                const approved = Boolean(whitelistMap[row.wallet]);
                const isSel = Boolean(selected[row.wallet]);
                const ts = toNum(row.updated_at, 0);
                const whenMs = ts > 1e12 ? ts : ts * 1000;
                return (
                  <tr key={row.wallet} className={isSel ? 'sel' : undefined}>
                    <td>
                      <button
                        type="button"
                        className={`au-check ${isSel ? 'on' : ''}`}
                        onClick={() => toggleWallet(row.wallet, row.status)}
                        aria-pressed={isSel}
                        aria-label={`Select wallet ${shortAddr(row.wallet)}`}
                        style={{ background: 'none', border: 0, padding: 0 }}
                      >
                        <span className="box">
                          <IconCheck />
                        </span>
                      </button>
                    </td>
                    <td className="key">Investor #{idx + 1}</td>
                    <td className="data" title={row.wallet}>{shortAddr(row.wallet)}</td>
                    <td>
                      <span className={`au-chip ${passed ? 'positive' : ''}`}>
                        {passed ? 'Passed' : row.status}
                      </span>
                    </td>
                    <td>
                      <span className={`au-chip ${approved ? 'positive' : ''}`}>
                        {approved ? 'Approved' : 'Not yet'}
                      </span>
                    </td>
                    <td>{formatDateShort(whenMs)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="au-card" style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <h2 className="au-h2">Approve or remove by address</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>
            Manually whitelist or remove any Stellar wallet on {selectedPool?.name ?? 'the selected pool'} (for OTC or manual KYC approvals).
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <label className="au-field" style={{ flex: '1 1 360px' }}>
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Stellar wallet address</span>
            <span className="au-input">
              <input
                className="data"
                value={manualAddr}
                onChange={(e) => setManualAddr(e.target.value)}
                placeholder="G…"
              />
            </span>
          </label>
          <button
            type="button"
            className="au-btn secondary"
            disabled={!manualAddr.trim() || busy !== null || !selectedPool}
            onClick={() => void handleManual('remove')}
          >
            Remove address
          </button>
          <button
            type="button"
            className="au-btn brand"
            disabled={!manualAddr.trim() || busy !== null || !selectedPool}
            onClick={() => void handleManual('approve')}
          >
            Approve address
          </button>
        </div>
      </div>
    </AdminShell>
  );
}
