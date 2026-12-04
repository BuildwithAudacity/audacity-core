'use client';

import { useSyncExternalStore } from 'react';
import {
  clearTxProgress,
  getTxProgress,
  subscribeTxProgress,
  type TxProgressState,
  type TxStage,
} from '../actions.ts';
import { explorerTxUrl } from './api.ts';
import { IconAlertCircle, IconCheckCircle, IconClock, IconExternal } from './icons.tsx';

export function useTxProgress(): TxProgressState | null {
  return useSyncExternalStore(subscribeTxProgress, getTxProgress, () => null);
}

const STEPS: Array<{ key: TxStage; label: string }> = [
  { key: 'building', label: '1. Prepare' },
  { key: 'signing', label: '2. Sign in Varial' },
  { key: 'submitting', label: '3. Confirm on Stellar' },
];

function stepIndex(stage: TxStage): number {
  if (stage === 'building') return 0;
  if (stage === 'signing') return 1;
  if (stage === 'submitting') return 2;
  if (stage === 'confirmed') return 3;
  return -1;
}

function headlineFor(tx: TxProgressState): string {
  switch (tx.stage) {
    case 'building':
      return `${tx.label}: Step 1 of 3 — preparing transaction…`;
    case 'signing':
      return `${tx.label}: Step 2 of 3 — approve the prompt in your Varial wallet…`;
    case 'submitting':
      return `${tx.label}: Step 3 of 3 — confirming on Stellar Testnet & updating data…`;
    case 'confirmed':
      return `${tx.label} confirmed on Stellar Testnet.`;
    case 'error':
      return `${tx.label} did not complete: ${tx.error ?? 'please try again.'}`;
  }
}

export function TxStatusBanner() {
  const tx = useTxProgress();
  if (!tx) return null;

  const activeIdx = stepIndex(tx.stage);
  const tone = tx.stage === 'confirmed' ? 'positive' : tx.stage === 'error' ? 'negative' : '';

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 35,
        padding: '10px 32px 0',
        background: 'transparent',
      }}
    >
      <div
        className={`au-banner ${tone}`}
        style={{
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          boxShadow: '0 4px 16px rgba(12, 13, 15, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
          {tx.stage === 'confirmed' ? (
            <IconCheckCircle />
          ) : tx.stage === 'error' ? (
            <IconAlertCircle />
          ) : (
            <IconClock />
          )}
          <span style={{ fontWeight: 500 }}>{headlineFor(tx)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {tx.stage !== 'error' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {STEPS.map((s, idx) => {
                const isDone = activeIdx > idx;
                const isNow = activeIdx === idx;
                return (
                  <span
                    key={s.key}
                    className={`au-chip ${isDone ? 'positive' : isNow ? 'brand' : 'outline'}`}
                    style={{ fontSize: 11 }}
                  >
                    {isDone ? '✓ ' : ''}{s.label}
                  </span>
                );
              })}
            </div>
          )}

          {tx.stage === 'confirmed' && tx.hash && (
            <a
              href={explorerTxUrl(tx.hash)}
              target="_blank"
              rel="noreferrer"
              className="au-btn ghost sm"
              style={{ height: 26, padding: '0 8px', fontSize: 12 }}
            >
              Explorer <IconExternal size="s14" />
            </a>
          )}

          {(tx.stage === 'confirmed' || tx.stage === 'error') && (
            <button
              type="button"
              className="au-btn ghost sm"
              onClick={clearTxProgress}
              style={{ height: 26, padding: '0 8px', fontSize: 12 }}
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
