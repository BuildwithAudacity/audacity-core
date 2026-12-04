'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AUDACITY_MARK_DARK,
  IconArrowRight,
  IconCaretRight,
  IconClock,
  IconIdCard,
  IconLock,
  IconWallet,
  authedApiJson,
  errorMessage,
  shortAddr,
  useWallet,
} from '@audacity/ui';
import { useInvestor } from './investor-context.tsx';

export function InvestorStartView() {
  const wallet = useWallet();
  const { activeWallet, isConnectedWallet, kyc, whitelisted, refresh, silentRefresh } = useInvestor();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [who, setWho] = useState<'ind' | 'co'>('ind');
  const [companyName, setCompanyName] = useState('');
  const [kycBusy, setKycBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [walletError, setWalletError] = useState('');

  const kycPassed = kyc?.status === 'passed';
  const isApproved = Boolean(whitelisted);

  useEffect(() => {
    if (isConnectedWallet && step === 1) {
      if (kycPassed) setStep(3);
      else setStep(2);
    }
  }, [isConnectedWallet, kycPassed, step]);

  // Auto-advance from Step 2 to Step 3 the moment Persona webhook marks KYC passed,
  // and silently poll every 5s while waiting on KYC (Step 2) or wallet approval (Step 3).
  useEffect(() => {
    if (step === 2 && kycPassed) setStep(3);
  }, [step, kycPassed]);

  useEffect(() => {
    if (!isConnectedWallet) return;
    const waitingKyc = step === 2 && !kycPassed;
    const waitingApproval = step === 3 && !isApproved;
    if (!waitingKyc && !waitingApproval) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      silentRefresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [isConnectedWallet, step, kycPassed, isApproved, silentRefresh]);

  async function handleConnectVarial() {
    setWalletError('');
    try {
      await wallet.connect();
      setStep(2);
    } catch (err) {
      setWalletError(errorMessage(err));
    }
  }

  async function handleStartKyc() {
    setStatusMsg('');
    setKycBusy(true);
    try {
      const addr = wallet.address ?? await wallet.connect();
      const res = await authedApiJson<{ url?: string; status?: string; alreadyPassed?: boolean; error?: string }>('/kyc/start', wallet, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          wallet: addr,
          accountType: who === 'co' ? 'company' : 'individual',
          ...(who === 'co' && companyName.trim() ? { companyName: companyName.trim() } : {}),
        }),
      });
      if (res.alreadyPassed) {
        setStatusMsg('Your identity check is already passed.');
        setStep(3);
      } else if (res.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
        setStatusMsg('Verification opened in a new tab. Once finished, refresh status below.');
      } else {
        setStatusMsg(res.status ? `Identity check status: ${res.status}` : 'Identity check started.');
      }
      refresh();
    } catch (err) {
      setStatusMsg(errorMessage(err));
    } finally {
      setKycBusy(false);
    }
  }

  const stepsMeta = [
    { idx: 1 as const, label: 'Connect your wallet' },
    { idx: 2 as const, label: 'Verify your identity' },
    { idx: 3 as const, label: 'Wallet approval' },
  ];

  const kycTitle = kycPassed
    ? 'Identity check passed'
    : kycBusy
      ? 'Opening verification…'
      : who === 'ind'
        ? 'Check your ID and take a selfie'
        : 'Verify your company and director ID';

  const kycBtn = kycPassed ? '✓ Done' : kycBusy ? 'Checking…' : 'Start the check';

  return (
    <div className="au" style={{ minHeight: '100vh', background: 'var(--surface-50)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          height: 64,
          padding: '0 32px',
          background: 'var(--surface-0)',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <a
          href="/"
          style={{
            display: 'inline-flex',
            gap: 10,
            alignItems: 'center',
            color: 'var(--ink)',
            textDecoration: 'none',
            fontWeight: 600,
          }}
        >
          <img src={AUDACITY_MARK_DARK} alt="" style={{ height: 24 }} />
          Receivables
        </a>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="au-chip outline">Test network</span>
          <Link href="/" style={{ fontSize: 13, color: 'var(--ink-3)', textDecoration: 'none' }}>
            Already set up? Go to overview
          </Link>
        </div>
      </div>

      <div
        style={{
          maxWidth: 1040,
          margin: '0 auto',
          padding: '48px 32px 64px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 40,
          alignItems: 'flex-start',
        }}
      >
        <div style={{ flex: '1 1 220px', display: 'grid', gap: 4 }}>
          <span className="au-label" style={{ margin: '0 12px 12px' }}>
            Get started · about 10 minutes
          </span>
          {stepsMeta.map((s) => {
            const done = step > s.idx || (s.idx === 3 && isApproved) || (s.idx === 1 && isConnectedWallet) || (s.idx === 2 && kycPassed);
            const now = step === s.idx && !done;
            return (
              <button
                key={s.idx}
                type="button"
                onClick={() => setStep(s.idx)}
                style={{
                  display: 'flex',
                  gap: 12,
                  alignItems: 'center',
                  padding: '10px 12px',
                  background: now ? '#FFFFFF' : 'transparent',
                  borderRadius: 4,
                  border: 0,
                  cursor: 'pointer',
                  textAlign: 'left',
                  font: 'inherit',
                }}
              >
                <span
                  style={{
                    width: 24,
                    height: 24,
                    display: 'grid',
                    placeItems: 'center',
                    font: '500 11px/1 var(--font-data)',
                    border: `1px solid ${now ? '#0C0D0F' : done ? '#EEF2FD' : '#8B919C'}`,
                    background: now ? '#0C0D0F' : done ? '#EEF2FD' : 'transparent',
                    color: now ? '#FFFFFF' : done ? '#0C52FF' : '#6B7079',
                  }}
                >
                  {done ? '✓' : String(s.idx)}
                </span>
                <span style={{ fontSize: 14, fontWeight: 500, color: now || done ? '#0C0D0F' : '#6B7079' }}>
                  {s.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="au-card" style={{ flex: '3 1 520px', minWidth: 0, padding: 40, display: 'grid', gap: 28 }}>
          {step === 1 && (
            <div style={{ display: 'grid', gap: 24 }}>
              <div style={{ display: 'grid', gap: 8 }}>
                <span className="au-label brand">Step 1 of 3</span>
                <h1 className="au-h1">Connect your wallet</h1>
                <p style={{ margin: 0, color: 'var(--ink-2)' }}>
                  This is the wallet you’ll invest from and get paid back to. Use one that only you or your company controls.
                </p>
              </div>

              <div style={{ display: 'grid', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => void handleConnectVarial()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: 16,
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    background: 'var(--surface-0)',
                    font: 'inherit',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'var(--surface-50)', color: 'var(--ink)' }}>
                    <IconWallet />
                  </span>
                  <span style={{ flex: 1, fontWeight: 500 }}>Varial (Freighter)</span>
                  {isConnectedWallet && <span className="au-chip positive">Connected</span>}
                  <span style={{ color: 'var(--ink-3)' }}>
                    <IconCaretRight />
                  </span>
                </button>

                <button
                  type="button"
                  disabled
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: 16,
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    background: 'var(--surface-0)',
                    font: 'inherit',
                    color: 'var(--ink-3)',
                    cursor: 'not-allowed',
                    textAlign: 'left',
                    opacity: 0.72,
                  }}
                >
                  <span style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'var(--surface-50)', color: 'var(--ink-3)' }}>
                    <IconWallet />
                  </span>
                  <span style={{ flex: 1, fontWeight: 500 }}>LOBSTR</span>
                  <span className="au-chip outline">Planned</span>
                </button>

                <button
                  type="button"
                  disabled
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: 16,
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    background: 'var(--surface-0)',
                    font: 'inherit',
                    color: 'var(--ink-3)',
                    cursor: 'not-allowed',
                    textAlign: 'left',
                    opacity: 0.72,
                  }}
                >
                  <span style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'var(--surface-50)', color: 'var(--ink-3)' }}>
                    <IconWallet />
                  </span>
                  <span style={{ flex: 1, fontWeight: 500 }}>xBull</span>
                  <span className="au-chip outline">Planned</span>
                </button>
              </div>

              {walletError && (
                <div className="au-banner negative">
                  <span>{walletError}</span>
                </div>
              )}

              <p style={{ margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--ink-3)' }}>
                Audacity Receivables runs on the Stellar network. Don’t have a wallet?{' '}
                <a href="https://varialwallet.com" target="_blank" rel="noreferrer">
                  How to set one up
                </a>
              </p>
            </div>
          )}

          {step === 2 && (
            <div style={{ display: 'grid', gap: 24 }}>
              <div style={{ display: 'grid', gap: 8 }}>
                <span className="au-label brand">Step 2 of 3</span>
                <h1 className="au-h1">Verify your identity</h1>
                <p style={{ margin: 0, color: 'var(--ink-2)' }}>
                  We have to check who invests. It’s done by our verification partner and usually takes about 5 minutes.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setWho('ind')}
                  aria-pressed={who === 'ind'}
                  style={{
                    display: 'grid',
                    gap: 6,
                    textAlign: 'left',
                    padding: 18,
                    border: `1px solid ${who === 'ind' ? '#0C52FF' : '#E4E7EE'}`,
                    background: who === 'ind' ? '#EEF2FD' : '#FFFFFF',
                    borderRadius: 8,
                    font: 'inherit',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>I’m investing for myself</span>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
                    You’ll need a government ID and a quick selfie.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setWho('co')}
                  aria-pressed={who === 'co'}
                  style={{
                    display: 'grid',
                    gap: 6,
                    textAlign: 'left',
                    padding: 18,
                    border: `1px solid ${who === 'co' ? '#0C52FF' : '#E4E7EE'}`,
                    background: who === 'co' ? '#EEF2FD' : '#FFFFFF',
                    borderRadius: 8,
                    font: 'inherit',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 600 }}>I’m investing for a company</span>
                  </span>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
                    You’ll need company documents and directors’ IDs.
                  </span>
                </button>
              </div>

              {who === 'co' && (
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Company legal name</span>
                  <span className="au-input">
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Acme Capital Ltd"
                    />
                  </span>
                </label>
              )}

              <div style={{ border: '1px solid var(--line-strong)', borderRadius: 8, overflow: 'hidden' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 16px',
                    background: 'var(--surface-50)',
                    borderBottom: '1px solid var(--line)',
                    fontSize: 12,
                    color: 'var(--ink-3)',
                  }}
                >
                  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                    <IconLock size="s14" /> Secure verification
                  </span>
                  <span>by Persona</span>
                </div>
                <div style={{ padding: 24, display: 'grid', gap: 12, justifyItems: 'start' }}>
                  <span style={{ color: 'var(--ink-3)' }}>
                    <IconIdCard size="s32" />
                  </span>
                  <span style={{ fontWeight: 600 }}>{kycTitle}</span>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
                    Verification opens in a new tab with our partner. Your details go straight to Persona; Audacity only sees whether you passed.
                  </span>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="au-btn secondary sm"
                      disabled={kycBusy || kycPassed || (who === 'co' && !companyName.trim())}
                      onClick={() => void handleStartKyc()}
                    >
                      {kycBtn}
                    </button>
                    <button
                      type="button"
                      className="au-btn ghost sm"
                      onClick={refresh}
                    >
                      Refresh status
                    </button>
                  </div>
                </div>
              </div>

              {statusMsg && (
                <div className="au-banner">
                  <span>{statusMsg}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button type="button" className="au-btn secondary" onClick={() => setStep(1)}>
                  Back
                </button>
                <button
                  type="button"
                  className="au-btn primary"
                  disabled={!kycPassed}
                  onClick={() => setStep(3)}
                >
                  Continue{' '}
                  <span className="ic">
                    <IconArrowRight />
                  </span>
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div style={{ display: 'grid', gap: 24 }}>
              <div style={{ display: 'grid', gap: 8 }}>
                <span className="au-label brand">Step 3 of 3</span>
                <h1 className="au-h1">
                  {isApproved ? 'You’re ready to invest' : 'Wallet approval'}
                </h1>
                <p style={{ margin: 0, color: 'var(--ink-2)' }}>
                  {isApproved
                    ? 'Your identity is checked and your wallet is approved. Pick a pool to make your first investment.'
                    : 'Only approved wallets can invest. Our team adds yours once your identity check has passed.'}
                </p>
              </div>

              <div className="au-card quiet" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <span
                  style={{
                    width: 40,
                    height: 40,
                    display: 'grid',
                    placeItems: 'center',
                    background: 'var(--surface-0)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <IconWallet />
                </span>
                <span style={{ flex: 1, display: 'grid', minWidth: 180 }}>
                  <span style={{ fontWeight: 500 }}>Your wallet</span>
                  <span className="data" style={{ color: 'var(--ink-3)' }}>
                    {shortAddr(activeWallet)}
                  </span>
                </span>
                <span className={`au-chip ${isApproved ? 'positive' : ''}`}>
                  {isApproved ? 'Approved' : 'Waiting for approval'}
                </span>
              </div>

              <div style={{ display: 'grid' }}>
                <div className="au-kv">
                  <span>Identity check</span>
                  <span style={{ color: kycPassed ? 'var(--positive)' : 'var(--ink-2)' }}>
                    {kycPassed ? 'Passed' : (kyc?.status ?? 'Not checked yet')}
                  </span>
                </div>
                <div className="au-kv" style={{ borderBottom: 0 }}>
                  <span>Wallet approval</span>
                  <span>{isApproved ? 'Approved' : 'Waiting for approval'}</span>
                </div>
              </div>

              {!isApproved ? (
                <div className="au-banner">
                  <IconClock />
                  <span>
                    Our team approves wallets after the identity check, usually within one working day.
                    This page checks automatically every few seconds and will unlock as soon as your wallet is approved.
                  </span>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Link href="/pools" className="au-btn primary">
                    Choose a pool{' '}
                    <span className="ic">
                      <IconArrowRight />
                    </span>
                  </Link>
                  <Link href="/setup" className="au-btn secondary">
                    Go to overview
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
