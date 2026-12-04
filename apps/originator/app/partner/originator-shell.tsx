'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
  AUDACITY_MARK_DARK,
  DemoModeBanner,
  IconBell,
  IconCalendar,
  IconHelp,
  IconOverview,
  IconPlus,
  IconReceipt,
  IconSettings,
  IconTruck,
  TxStatusBanner,
  WalletGateCard,
  errorMessage,
  shortAddr,
  useWallet,
} from '@audacity/ui';
import { useOriginator } from './originator-context.tsx';

export type OrgNavKey = 'overview' | 'invoices' | 'payments' | 'carriers';

export function OriginatorShell({
  active,
  maxWidth,
  children,
}: {
  active: OrgNavKey;
  maxWidth?: number;
  children: ReactNode;
}) {
  const wallet = useWallet();
  const {
    activeWallet,
    isConnectedWallet,
    isDemoMode,
    enterDemo,
    exitDemo,
    config,
    partnerName,
    partnerInitials,
    invoices,
  } = useOriginator();
  const [showBell, setShowBell] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletErr, setWalletErr] = useState('');

  const readyCount = invoices.filter((i) => i.status === 'Verified').length;
  const lateCount = invoices.filter((i) => i.status === 'Late' || i.status === 'Defaulted').length;
  const needsWallet = !isConnectedWallet && !isDemoMode;
  const isKnownOriginator = Boolean(
    isConnectedWallet && config && (
      activeWallet === config.originator
      || Boolean(config.originatorPoolsByAddress?.[activeWallet]?.length)
    ),
  );

  async function handleWalletClick() {
    setWalletErr('');
    setConnecting(true);
    try {
      if (isConnectedWallet) await wallet.switchAccount();
      else await wallet.connect();
    } catch (e) {
      setWalletErr(errorMessage(e));
    } finally {
      setConnecting(false);
    }
  }

  return (
    <div className="au au-page">
      <nav className="au-side" aria-label="Main menu">
        <a href="/" className="brandrow">
          <img src={AUDACITY_MARK_DARK} alt="" style={{ height: 24 }} />
          Receivables{' '}
          <span
            style={{
              fontSize: 11,
              fontWeight: 500,
              color: 'var(--freight)',
              border: '1px solid var(--line)',
              padding: '2px 6px',
              borderRadius: 4,
            }}
          >
            Partner
          </span>
        </a>

        <Link
          href="/add"
          className="au-btn primary"
          style={{ margin: '0 4px 16px', justifyContent: 'center' }}
        >
          <IconPlus size="s14" /> Add invoice
        </Link>

        <Link href="/" className={active === 'overview' ? 'it on' : 'it'}>
          <IconOverview />
          <span>Overview</span>
        </Link>
        <Link href="/invoices" className={active === 'invoices' ? 'it on' : 'it'}>
          <IconReceipt />
          <span>Invoices</span>
        </Link>
        <Link href="/payments" className={active === 'payments' ? 'it on' : 'it'}>
          <IconCalendar />
          <span>Payments due</span>
        </Link>
        <Link href="/carriers" className={active === 'carriers' ? 'it on' : 'it'}>
          <IconTruck />
          <span>Carriers</span>
        </Link>

        <span className="spacer" style={{ flex: 1 }} />

        <Link href="/carriers" className="it" title="Partner wallet & carrier settings">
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
          <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', fontWeight: 600 }}>
            <span
              style={{
                width: 32,
                height: 32,
                display: 'grid',
                placeItems: 'center',
                background: 'var(--surface-50)',
                border: '1px solid var(--line)',
                font: '600 12px/1 var(--font-data)',
              }}
            >
              {partnerInitials}
            </span>
            {partnerName}
          </span>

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
              {(readyCount > 0 || lateCount > 0) && (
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
                    <strong style={{ color: 'var(--ink)' }}>{readyCount}</strong>{' '}
                    invoice{readyCount === 1 ? '' : 's'} checked and ready to draw.
                  </div>
                  {lateCount > 0 && (
                    <div>
                      <strong style={{ color: 'var(--negative)' }}>{lateCount}</strong>{' '}
                      invoice{lateCount === 1 ? '' : 's'} late or not repaid.
                    </div>
                  )}
                </div>
                <Link href="/invoices" onClick={() => setShowBell(false)} style={{ fontSize: 13 }}>
                  View all invoices
                </Link>
              </div>
            )}

            {isConnectedWallet ? (
              <button
                type="button"
                className="au-wallet"
                onClick={() => void handleWalletClick()}
                title={`${activeWallet} (click to switch account)`}
                style={{ background: 'var(--surface-0)', color: 'var(--ink)', cursor: 'pointer' }}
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
            roleLabel="partner"
            sampleAddress={activeWallet}
            onConnect={() => void handleWalletClick()}
            onExit={exitDemo}
          />
        )}

        <TxStatusBanner />

        {isConnectedWallet && config && !isKnownOriginator && (
          <div style={{ padding: '12px 32px 0' }}>
            <div className="au-banner warning">
              <span>
                Connected wallet <strong className="data">{shortAddr(activeWallet)}</strong> is not assigned to an originator pool yet. Ask the Audacity team to assign your wallet in Admin → Two-key actions.
              </span>
            </div>
          </div>
        )}

        {walletErr && !needsWallet && (
          <div style={{ padding: '12px 32px 0' }}>
            <div className="au-banner negative" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{walletErr}</span>
              <button type="button" className="au-btn ghost sm" onClick={() => setWalletErr('')}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="au-body" style={maxWidth ? { maxWidth } : undefined}>
          {needsWallet ? (
            <WalletGateCard
              eyebrow="Originator partner"
              title="Connect your partner wallet"
              description="Connect your approved Stellar originator wallet in Varial to submit freight invoices, upload delivery documents, draw advances, and manage haulage carriers."
              onConnect={() => void handleWalletClick()}
              onEnterDemo={enterDemo}
              demoLabel="Preview sample partner"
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
