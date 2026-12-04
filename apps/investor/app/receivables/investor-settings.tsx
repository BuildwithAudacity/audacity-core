'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  IconCopy,
  IconSignOut,
  IconWallet,
  apiJson,
  authedApiJson,
  errorMessage,
  formatDateShort,
  shortAddr,
  toNum,
  useWallet,
  type ApiNotificationPrefs,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';

export function InvestorSettingsView() {
  const wallet = useWallet();
  const { activeWallet, isConnectedWallet, kyc, whitelisted } = useInvestor();

  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState('');
  const [n1, setN1] = useState(true);
  const [n2, setN2] = useState(true);
  const [n3, setN3] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState('');
  const [prefsErr, setPrefsErr] = useState('');
  const [walletMsg, setWalletMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!activeWallet) return;
    apiJson<ApiNotificationPrefs>(`/notifications/${encodeURIComponent(activeWallet)}`)
      .then((res) => {
        if (cancelled) return;
        setEmail(res.email ?? '');
        setN1(Boolean(res.prefs?.roundClose));
        setN2(Boolean(res.prefs?.lateNotices));
        setN3(Boolean(res.prefs?.monthlySummary));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeWallet]);

  async function handleSavePrefs() {
    setPrefsBusy(true);
    setPrefsMsg('');
    setPrefsErr('');
    try {
      const addr = wallet.address ?? await wallet.connect();
      await authedApiJson<ApiNotificationPrefs>(`/notifications/${encodeURIComponent(addr)}`, wallet, {
        method: 'PUT',
        body: JSON.stringify({
          email: email.trim(),
          prefs: {
            roundClose: n1,
            payouts: n1,
            lateNotices: n2,
            monthlySummary: n3,
          },
        }),
      });
      setPrefsMsg('Notification preferences saved.');
    } catch (e) {
      setPrefsErr(errorMessage(e));
    } finally {
      setPrefsBusy(false);
    }
  }

  const kycPassed = kyc?.status === 'passed';
  const kycDate = kyc?.updated_at
    ? formatDateShort(toNum(kyc.updated_at, 0) > 1e12 ? toNum(kyc.updated_at) : toNum(kyc.updated_at) * 1000)
    : null;

  function copyAddress() {
    void navigator.clipboard?.writeText(activeWallet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleSwitchOrConnect() {
    setWalletMsg('');
    try {
      if (isConnectedWallet) await wallet.switchAccount();
      else await wallet.connect();
    } catch (e) {
      setWalletMsg(errorMessage(e));
    }
  }

  async function handleDisconnect() {
    setWalletMsg('');
    try {
      await wallet.disconnectWallet();
    } catch (e) {
      setWalletMsg(errorMessage(e));
    }
  }

  const toggles = [
    {
      label: 'A round closes',
      desc: 'When your requests go through and share prices are set.',
      on: n1,
      toggle: () => setN1((v) => !v),
    },
    {
      label: 'An invoice is late',
      desc: 'When an invoice in a pool you’re in is more than 30 days late.',
      on: n2,
      toggle: () => setN2((v) => !v),
    },
    {
      label: 'Monthly summary',
      desc: 'A monthly recap of your holdings and pool activity.',
      on: n3,
      toggle: () => setN3((v) => !v),
    },
  ];

  return (
    <InvestorShell active="settings" maxWidth={860}>
      <h1 className="au-h1">Settings</h1>

      <div className="au-card" style={{ display: 'grid', gap: 4 }}>
        <h2 className="au-h2" style={{ marginBottom: 8 }}>Your account</h2>
        <div className="au-kv">
          <span>Account</span>
          <span>Wallet account</span>
        </div>
        <div className="au-kv">
          <span>Email</span>
          <span style={{ color: email ? 'var(--ink)' : 'var(--ink-3)' }}>
            {email || 'Not linked yet'}
          </span>
        </div>
        <div className="au-kv">
          <span>Investor type</span>
          <span>Individual</span>
        </div>
        <div className="au-kv" style={{ borderBottom: 0 }}>
          <span>Identity check</span>
          <span style={{ color: kycPassed ? 'var(--positive)' : 'var(--warning)' }}>
            {kycPassed
              ? `Passed${kycDate ? ` · ${kycDate}` : ''}`
              : (kyc?.status ?? 'Not checked yet')}
          </span>
        </div>
      </div>

      <div className="au-card" style={{ display: 'grid', gap: 16 }}>
        <h2 className="au-h2">Wallet</h2>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ width: 40, height: 40, display: 'grid', placeItems: 'center', background: 'var(--surface-50)' }}>
            <IconWallet />
          </span>
          <span style={{ flex: 1, display: 'grid', minWidth: 200 }}>
            <span style={{ fontWeight: 500 }}>Varial (Freighter)</span>
            <span className="data" style={{ color: 'var(--ink-3)' }}>{shortAddr(activeWallet)}</span>
          </span>
          <span className={`au-chip ${whitelisted ? 'positive' : ''}`}>
            {whitelisted ? 'Approved' : 'Not approved'}
          </span>
          <button type="button" className="au-btn secondary sm" onClick={copyAddress}>
            <IconCopy size="s14" /> {copied ? 'Copied' : 'Copy address'}
          </button>
        </div>
        <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
          To use a different wallet, it needs to be approved first.{' '}
          <button
            type="button"
            onClick={() => void handleSwitchOrConnect()}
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
            {isConnectedWallet ? 'Switch wallet' : 'Connect Varial wallet'}
          </button>
        </p>
        {walletMsg && (
          <div className="au-banner negative">
            <span>{walletMsg}</span>
          </div>
        )}
      </div>

      <div className="au-card" style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h2 className="au-h2">Emails & notifications</h2>
          <span className="au-chip positive">Saved per wallet</span>
        </div>
        <label className="au-field" style={{ marginBottom: 8 }}>
          <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Email address</span>
          <span className="au-input">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </span>
        </label>
        {toggles.map((item, idx) => (
          <div
            key={item.label}
            style={{
              display: 'flex',
              gap: 16,
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 0',
              borderBottom: idx < toggles.length - 1 ? '1px solid var(--line)' : 0,
            }}
          >
            <span style={{ display: 'grid', gap: 2 }}>
              <span style={{ fontWeight: 500 }}>{item.label}</span>
              <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{item.desc}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={item.on}
              aria-label={item.label}
              onClick={item.toggle}
              style={{
                width: 44,
                height: 26,
                borderRadius: 999,
                border: 0,
                padding: 3,
                background: item.on ? '#0C52FF' : '#CDD2DC',
                cursor: 'pointer',
                display: 'flex',
                justifyContent: item.on ? 'flex-end' : 'flex-start',
              }}
            >
              <span style={{ width: 20, height: 20, borderRadius: '50%', background: '#FFFFFF' }} />
            </button>
          </div>
        ))}
        {prefsErr && (
          <div className="au-banner negative">
            <span>{prefsErr}</span>
          </div>
        )}
        {prefsMsg && (
          <div className="au-banner positive">
            <span>{prefsMsg}</span>
          </div>
        )}
        <div style={{ paddingTop: 8 }}>
          <button
            type="button"
            className="au-btn primary sm"
            disabled={prefsBusy}
            onClick={() => void handleSavePrefs()}
          >
            {prefsBusy ? 'Sign to save…' : 'Save preferences'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {isConnectedWallet ? (
          <button type="button" className="au-btn secondary" onClick={() => void handleDisconnect()}>
            <IconSignOut size="s14" /> Disconnect wallet
          </button>
        ) : (
          <Link href="/start" className="au-btn secondary">
            <IconSignOut size="s14" /> Go to setup
          </Link>
        )}
      </div>
    </InvestorShell>
  );
}
