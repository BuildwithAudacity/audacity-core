'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconArrowRight, IconInfo, IconWallet } from './icons.tsx';
import { shortAddr } from './api.ts';

export function useDemoMode(storageKey: string, isConnectedWallet: boolean) {
  const [isDemoMode, setIsDemoMode] = useState(false);

  useEffect(() => {
    if (isConnectedWallet) {
      setIsDemoMode(false);
      return;
    }
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo') === '1') {
        window.sessionStorage.setItem(storageKey, '1');
        setIsDemoMode(true);
        return;
      }
      if (window.sessionStorage.getItem(storageKey) === '1') {
        setIsDemoMode(true);
      }
    } catch { /* ignore storage errors */ }
  }, [storageKey, isConnectedWallet]);

  const enterDemo = useCallback(() => {
    setIsDemoMode(true);
    try { window.sessionStorage.setItem(storageKey, '1'); } catch { /* ignore */ }
  }, [storageKey]);

  const exitDemo = useCallback(() => {
    setIsDemoMode(false);
    try { window.sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
  }, [storageKey]);

  return { isDemoMode: !isConnectedWallet && isDemoMode, enterDemo, exitDemo };
}

export function DemoModeBanner({
  roleLabel,
  sampleAddress,
  onConnect,
  onExit,
}: {
  roleLabel: string;
  sampleAddress: string;
  onConnect: () => void;
  onExit: () => void;
}) {
  return (
    <div className="au-demo-bar" role="status">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <IconInfo size="s18" />
        <span>
          <strong>Preview mode:</strong> viewing sample {roleLabel} account{' '}
          <span className="data">({shortAddr(sampleAddress)})</span>. Connect your own Varial wallet to sign actions.
        </span>
      </span>
      <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
        <button type="button" className="au-btn brand sm" onClick={onConnect}>
          Connect wallet
        </button>
        <button type="button" className="au-btn ghost sm" onClick={onExit}>
          Exit preview
        </button>
      </span>
    </div>
  );
}

export function WalletGateCard({
  eyebrow,
  title,
  description,
  onConnect,
  onEnterDemo,
  demoLabel = 'Preview sample account',
  secondaryHref,
  secondaryLabel,
  connecting,
  error,
}: {
  eyebrow: string;
  title: string;
  description: string;
  onConnect: () => void;
  onEnterDemo: () => void;
  demoLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  connecting?: boolean;
  error?: string;
}) {
  return (
    <div
      className="au-card"
      style={{
        maxWidth: 560,
        margin: '32px auto',
        padding: 32,
        display: 'grid',
        gap: 20,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span
          style={{
            width: 44,
            height: 44,
            display: 'grid',
            placeItems: 'center',
            background: 'var(--brand-tint)',
            color: 'var(--brand)',
            borderRadius: 8,
            flex: 'none',
          }}
        >
          <IconWallet />
        </span>
        <span className="au-label brand">{eyebrow}</span>
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        <h1 className="au-h1" style={{ fontSize: 24, lineHeight: '30px' }}>{title}</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: 14, lineHeight: '21px' }}>
          {description}
        </p>
      </div>

      {error && (
        <div className="au-banner negative">
          <span>{error}</span>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <button
          type="button"
          className="au-btn brand"
          disabled={connecting}
          onClick={onConnect}
        >
          {connecting ? 'Connecting…' : 'Connect Varial wallet'}{' '}
          <span className="ic">
            <IconArrowRight />
          </span>
        </button>
        {secondaryHref && secondaryLabel && (
          <a href={secondaryHref} className="au-btn secondary">
            {secondaryLabel}
          </a>
        )}
      </div>

      <div
        style={{
          borderTop: '1px solid var(--line)',
          paddingTop: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
          Don’t have the Varial extension installed yet?
        </span>
        <button type="button" className="au-btn ghost sm" onClick={onEnterDemo}>
          {demoLabel}
        </button>
      </div>
    </div>
  );
}
