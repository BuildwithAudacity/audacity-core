'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  AUDACITY_MARK_DARK,
  DemoModeBanner,
  IconBell,
  IconClock,
  IconHelp,
  IconMove,
  IconOverview,
  IconPools,
  IconSettings,
  IconTrack,
  TxStatusBanner,
  WalletGateCard,
  errorMessage,
  shortAddr,
  useWallet,
} from '@audacity/ui';
import { useInvestor } from './investor-context.tsx';

export type InvestorNavKey =
  | 'overview'
  | 'pools'
  | 'move'
  | 'activity'
  | 'track'
  | 'settings';

export function InvestorShell({
  active,
  maxWidth,
  children,
}: {
  active: InvestorNavKey;
  maxWidth?: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const wallet = useWallet();
  const {
    pools,
    selectedPool,
    selectedPoolAddress,
    setSelectedPoolAddress,
    activeWallet,
    isConnectedWallet,
    isDemoMode,
    enterDemo,
    exitDemo,
    requests,
    stats,
  } = useInvestor();

  const [showBell, setShowBell] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletErr, setWalletErr] = useState('');

  const pendingCount = requests.filter((r) => r.status === 'pending' || r.status === 'partial').length;
  const lateCount = Number(stats?.late ?? 0);
  const lateAfterDays = Number(selectedPool?.config?.late_after_days ?? 30) || 30;
  const isPublicPage = active === 'pools' || active === 'track';
  const needsWallet = !isPublicPage && !isConnectedWallet && !isDemoMode;

  async function handleWalletClick() {
    setWalletErr('');
    setConnecting(true);
    try {
      if (isConnectedWallet) {
        await wallet.switchAccount();
      } else {
        await wallet.connect();
      }
    } catch (err) {
      setWalletErr(errorMessage(err));
    } finally {
      setConnecting(false);
    }
  }

  const navItems: Array<{ key: InvestorNavKey; href: string; label: string; icon: ReactNode }> = [
    { key: 'overview', href: '/', label: 'Overview', icon: <IconOverview /> },
    { key: 'pools', href: '/pools', label: 'Pools', icon: <IconPools /> },
    { key: 'move', href: '/move', label: 'Invest or cash out', icon: <IconMove /> },
    { key: 'activity', href: '/activity', label: 'Activity', icon: <IconClock /> },
    { key: 'track', href: '/track', label: 'Track record', icon: <IconTrack /> },
  ];

  const isActive = (key: InvestorNavKey, href: string) =>
    active === key || pathname === href;

  return (
    <div className="au au-page">
      <nav className="au-side" aria-label="Main menu">
        <a href="/" className="brandrow">
          <img src={AUDACITY_MARK_DARK} alt="" style={{ height: 24 }} />
          Receivables
        </a>
        {navItems.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className={isActive(item.key, item.href) ? 'it on' : 'it'}
          >
            {item.icon}
            <span>{item.label}</span>
          </Link>
        ))}
        <span className="spacer" style={{ flex: 1 }} />
        <Link
          href="/settings"
          className={active === 'settings' ? 'it on' : 'it'}
        >
          <IconSettings />
          <span>Settings</span>
        </Link>
        <a href="/#faq" className="it">
          <IconHelp />
          <span>Help</span>
        </a>
      </nav>

      <div className="au-main">
        <div className="au-bar2" style={{ justifyContent: 'space-between', position: 'relative' }}>
          <label className="au-input" style={{ height: 40, minWidth: 280, gap: 10 }}>
            <span style={{ width: 8, height: 8, background: 'var(--freight)', flex: 'none' }} />
            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Pool</span>
            <select
              aria-label="Choose a pool"
              value={selectedPoolAddress}
              onChange={(e) => setSelectedPoolAddress(e.target.value)}
              style={{
                border: 0,
                background: 'transparent',
                font: '500 14px/20px var(--font-sans)',
                color: 'var(--ink)',
                flex: 1,
                outline: 0,
              }}
            >
              {pools.length === 0 && <option value="">Loading pools…</option>}
              {pools.map((p) => (
                <option key={p.address} value={p.address}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', position: 'relative', flexWrap: 'wrap' }}>
            <span className="au-chip outline">Test network</span>
            <button
              type="button"
              className="au-iconbtn"
              aria-label="Notifications"
              aria-expanded={showBell}
              onClick={() => setShowBell((v) => !v)}
              style={{ cursor: 'pointer', position: 'relative' }}
            >
              <IconBell />
              {(pendingCount > 0 || lateCount > 0) && (
                <span
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 9,
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: 'var(--brand)',
                  }}
                />
              )}
            </button>

            {showBell && (
              <div
                className="au-pop"
                style={{
                  position: 'absolute',
                  top: 48,
                  right: 0,
                  width: 300,
                  zIndex: 40,
                  border: '1px solid var(--line)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>Notifications</span>
                  <button
                    type="button"
                    className="au-btn ghost sm"
                    onClick={() => setShowBell(false)}
                    style={{ height: 24, padding: '0 8px' }}
                  >
                    Close
                  </button>
                </div>
                <div style={{ display: 'grid', gap: 8, fontSize: 13, color: 'var(--ink-2)' }}>
                  <div>
                    <strong style={{ color: 'var(--ink)' }}>{pendingCount}</strong>{' '}
                    request{pendingCount === 1 ? '' : 's'} waiting for the next round close.
                  </div>
                  {lateCount > 0 && (
                    <div>
                      <strong style={{ color: 'var(--warning)' }}>{lateCount}</strong>{' '}
                      invoice{lateCount === 1 ? '' : 's'} currently late (over {lateAfterDays} days).
                    </div>
                  )}
                </div>
                <Link
                  href="/activity"
                  onClick={() => setShowBell(false)}
                  style={{ fontSize: 13 }}
                >
                  Open activity
                </Link>
              </div>
            )}

            {isConnectedWallet ? (
              <button
                type="button"
                className="au-wallet"
                onClick={() => void handleWalletClick()}
                title={`${activeWallet} (click to switch account)`}
                style={{
                  background: 'var(--surface-0)',
                  color: 'var(--ink)',
                  cursor: 'pointer',
                }}
              >
                {shortAddr(activeWallet)}
              </button>
            ) : isDemoMode ? (
              <button
                type="button"
                className="au-btn secondary sm"
                onClick={() => void handleWalletClick()}
                title={`Previewing ${activeWallet} — click to connect Varial`}
              >
                Preview · {shortAddr(activeWallet)}
              </button>
            ) : (
              <button
                type="button"
                className="au-btn brand sm"
                disabled={connecting}
                onClick={() => void handleWalletClick()}
              >
                {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </div>
        </div>

        {isDemoMode && (
          <DemoModeBanner
            roleLabel="investor"
            sampleAddress={activeWallet}
            onConnect={() => void handleWalletClick()}
            onExit={exitDemo}
          />
        )}

        <TxStatusBanner />

        {walletErr && !needsWallet && (
          <div style={{ padding: '12px 32px 0' }}>
            <div className="au-banner negative" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{walletErr}</span>
              <button
                type="button"
                className="au-btn ghost sm"
                onClick={() => setWalletErr('')}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="au-body" style={maxWidth ? { maxWidth } : undefined}>
          {needsWallet ? (
            <WalletGateCard
              eyebrow="Investor app"
              title="Connect your wallet to view your account"
              description="Connect your Varial Stellar wallet to check balances, invest USDT into freight pools, or track cash-out requests. You can also browse live Pools and Track record without connecting."
              onConnect={() => void handleWalletClick()}
              onEnterDemo={enterDemo}
              demoLabel="Preview sample account"
              secondaryHref="/investor/start"
              secondaryLabel="First time? Get started"
              connecting={connecting}
              error={walletErr}
            />
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}
