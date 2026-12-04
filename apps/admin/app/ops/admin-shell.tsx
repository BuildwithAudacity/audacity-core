'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
  AUDACITY_MARK_DARK,
  IconCycle,
  IconHandCoins,
  IconLock,
  IconOverview,
  IconSealCheck,
  IconSettings,
  IconWallet,
  errorMessage,
  fmtMoney,
  shortAddr,
  useWallet,
} from '@audacity/ui';
import { useAdmin } from './admin-context.tsx';

export type AdmNavKey = 'overview' | 'review' | 'payments' | 'wallets' | 'round' | 'keys';

export function AdminShell({
  active,
  maxWidth,
  children,
}: {
  active: AdmNavKey;
  maxWidth?: number;
  children: ReactNode;
}) {
  const wallet = useWallet();
  const {
    pools,
    selectedPoolAddress,
    setSelectedPoolAddress,
    activeWallet,
    isConnectedWallet,
    fxRate,
  } = useAdmin();

  const [walletErr, setWalletErr] = useState('');

  async function handleWalletClick() {
    setWalletErr('');
    try {
      if (isConnectedWallet) await wallet.switchAccount();
      else await wallet.connect();
    } catch (e) {
      setWalletErr(errorMessage(e));
    }
  }

  return (
    <div className="au au-page">
      <nav className="au-side" aria-label="Main menu">
        <Link href="/" className="brandrow">
          <img src={AUDACITY_MARK_DARK} alt="" style={{ height: 24 }} />
          Receivables{' '}
          <span
            style={{
              fontSize: 11,
              fontWeight: 500,
              color: 'var(--on-brand)',
              background: 'var(--ink)',
              padding: '2px 6px',
              borderRadius: 4,
            }}
          >
            Admin
          </span>
        </Link>

        <Link href="/" className={active === 'overview' ? 'it on' : 'it'}>
          <IconOverview />
          <span>Overview</span>
        </Link>
        <Link href="/review" className={active === 'review' ? 'it on' : 'it'}>
          <IconSealCheck />
          <span>Invoices to check</span>
        </Link>
        <Link href="/payments" className={active === 'payments' ? 'it on' : 'it'}>
          <IconHandCoins />
          <span>Payments</span>
        </Link>
        <Link href="/wallets" className={active === 'wallets' ? 'it on' : 'it'}>
          <IconWallet />
          <span>Investor wallets</span>
        </Link>
        <Link href="/round" className={active === 'round' ? 'it on' : 'it'}>
          <IconCycle />
          <span>Close the round</span>
        </Link>
        <Link href="/keys" className={active === 'keys' ? 'it on' : 'it'}>
          <IconLock />
          <span>Two-key actions</span>
        </Link>

        <span className="spacer" style={{ flex: 1 }} />

        <Link href="/keys" className="it">
          <IconSettings />
          <span>Settings</span>
        </Link>
      </nav>

      <div className="au-main">
        <div className="au-bar2" style={{ justifyContent: 'space-between' }}>
          <label className="au-input" style={{ height: 40, minWidth: 260, gap: 10 }}>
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

          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span className="au-chip outline">Test network</span>
            <span className="au-chip">₦{fmtMoney(fxRate, 0)} per USDT</span>
            <button
              type="button"
              className="au-wallet"
              onClick={() => void handleWalletClick()}
              title={
                isConnectedWallet
                  ? `${activeWallet} (click to switch account)`
                  : `Viewing testnet ops ${activeWallet} — click to connect Varial`
              }
              style={{ background: 'var(--surface-0)', color: 'var(--ink)', cursor: 'pointer' }}
            >
              Ops · {shortAddr(activeWallet)}
            </button>
          </div>
        </div>

        {walletErr && (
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
          {children}
        </div>
      </div>
    </div>
  );
}
