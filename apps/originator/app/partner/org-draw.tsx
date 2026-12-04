'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconCheckCircle,
  IconExternal,
  IconPools,
  IconWallet,
  errorMessage,
  explorerTxUrl,
  fmtMoney,
  formatDateShort,
  fromUnits,
  getReceivablesApiUrl,
  humanCustomerLabel,
  performAction,
  shortAddr,
  toNum,
  unixToMs,
  useWallet,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

export function OrgDrawView() {
  const searchParams = useSearchParams();
  const idParam = searchParams.get('id');
  const wallet = useWallet();
  const { invoices, pools, fxRate, activeWallet, refresh } = useOriginator();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [confirmed, setConfirmed] = useState(false);
  const [txStage, setTxStage] = useState<0 | 1 | 2>(0);
  const [txHash, setTxHash] = useState('');
  const [txError, setTxError] = useState('');

  const invoice =
    invoices.find((i) => String(i.id) === idParam) ??
    invoices.find((i) => i.status === 'Verified') ??
    invoices[0] ??
    null;

  if (!invoice) {
    return (
      <OriginatorShell active="invoices" maxWidth={860}>
        <Link href="/invoices" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', color: 'var(--ink-3)', textDecoration: 'none', fontSize: 13 }}>
          <IconArrowLeft size="s14" /> Invoices
        </Link>
        <div className="au-card">No invoice selected to draw.</div>
      </OriginatorShell>
    );
  }

  const pool = pools.find((p) => p.address === invoice.pool) ?? null;
  const invNum = invoice.invoice_number || `INV-${invoice.id}`;
  const rate = toNum(invoice.fx_rate, 0) > 0 ? toNum(invoice.fx_rate) : fxRate;
  const faceUsdt = fromUnits(invoice.face_value) || (toNum(invoice.face_value_local, 0) / rate);
  const naira = toNum(invoice.face_value_local, 0) || faceUsdt * rate;
  const advRate = toNum(pool?.config?.advance_rate_bps, 8500) / 10_000;
  const discPct = toNum(pool?.config?.discount_rate_bps, 1200) / 100;
  const fee30Pct = (discPct * 30) / 365;
  const servAndProtPct =
    (toNum(pool?.config?.servicing_fee_bps, 100) + toNum(pool?.config?.protocol_fee_bps, 50)) / 100;
  const payoutAddress = pool?.config?.payout_address || activeWallet;
  const advanceUsdt = faceUsdt * advRate;
  const dueMs = unixToMs(invoice.due_date);
  const canDraw = invoice.status === 'Verified' && Boolean(pool);

  async function handleConfirm() {
    if (!confirmed || !invoice || !pool) return;
    setTxError('');
    setStep(2);
    setTxStage(0);
    try {
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: pool.address,
        method: 'fund_invoice',
        args: [{ type: 'u64', value: String(invoice.id) }],
        sign: wallet.sign,
      });
      setTxStage(1);
      setTxHash(result.hash ?? '');
      setTxStage(2);
      setStep(3);
      refresh();
    } catch (e) {
      setTxError(errorMessage(e));
      setStep(1);
    }
  }

  return (
    <OriginatorShell active="invoices" maxWidth={860}>
      <Link
        href={`/invoice?id=${encodeURIComponent(String(invoice.id))}`}
        style={{
          display: 'inline-flex',
          gap: 8,
          alignItems: 'center',
          color: 'var(--ink-3)',
          textDecoration: 'none',
          fontSize: 13,
          width: 'max-content',
        }}
      >
        <IconArrowLeft size="s14" /> {invNum}
      </Link>

      {step === 1 && (
        <div style={{ display: 'grid', gap: 24 }}>
          <h1 className="au-h1">Draw your advance</h1>

          <div className="au-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: 32, display: 'grid', gap: 24 }}>
              <div className="au-stat">
                <span className="au-label brand">You’ll receive</span>
                <div className="v hero">
                  {fmtMoney(advanceUsdt)}
                  <small>USDT</small>
                </div>
                <span className="sub">
                  {Math.round(advRate * 100)}% of {invNum} for {invoice.seller_ref || 'your carrier'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 220px', display: 'flex', gap: 12, alignItems: 'center', padding: '14px 16px', border: '1px solid var(--line)', borderRadius: 8 }}>
                  <span style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'var(--surface-50)', color: 'var(--freight)' }}>
                    <IconPools />
                  </span>
                  <span style={{ display: 'grid' }}>
                    <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>From</span>
                    <span style={{ fontWeight: 500 }}>{pool?.name ?? 'Freight Pool I'}</span>
                  </span>
                </div>

                <span style={{ color: 'var(--ink-3)' }}>
                  <IconArrowRight />
                </span>

                <div style={{ flex: '1 1 220px', display: 'flex', gap: 12, alignItems: 'center', padding: '14px 16px', border: '1px solid var(--line)', borderRadius: 8 }}>
                  <span style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'var(--surface-50)' }}>
                    <IconWallet />
                  </span>
                  <span style={{ display: 'grid' }}>
                    <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                      {payoutAddress === activeWallet ? 'To your wallet' : 'To pool payout address'}
                    </span>
                    <span className="data" style={{ color: 'var(--ink)', fontWeight: 500 }}>
                      {shortAddr(payoutAddress)}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '24px 32px',
                background: 'var(--surface-50)',
                borderTop: '1px solid var(--line)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '0 40px',
              }}
            >
              <div className="au-kv"><span>Invoice amount</span><span>₦{fmtMoney(naira, 0)}</span></div>
              <div className="au-kv"><span>Customer pays by</span><span>{formatDateShort(dueMs)}</span></div>
              <div className="au-kv"><span>Pool’s fee</span><span>About {fee30Pct.toFixed(2)}% for 30 days ({discPct.toFixed(1)}% APR)</span></div>
              <div className="au-kv"><span>Servicing and platform</span><span>{servAndProtPct.toFixed(2)}% of the invoice</span></div>
            </div>
          </div>

          {!pool && (
            <div className="au-banner negative">
              <span>
                The pool for {invNum} ({shortAddr(invoice.pool)}) is not active, so this advance cannot be drawn.
              </span>
            </div>
          )}

          {pool && !canDraw && (
            <div className="au-banner warning">
              <span>
                Only verified invoices can be drawn. {invNum} is currently <b>{invoice.status}</b>.
              </span>
            </div>
          )}

          {txError && (
            <div className="au-banner negative">
              <span>{txError}</span>
            </div>
          )}

          <button
            type="button"
            className={`au-check ${confirmed ? 'on' : ''}`}
            onClick={() => setConfirmed((v) => !v)}
            aria-pressed={confirmed}
            style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', font: 'inherit' }}
          >
            <span className="box">
              <IconCheck />
            </span>
            <span>
              I’ll pay this advance to {invoice.seller_ref || 'the carrier'}, and the customer will pay the invoice into Audacity’s collection account.
            </span>
          </button>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link href={`/invoice?id=${encodeURIComponent(String(invoice.id))}`} className="au-btn secondary">
              Back
            </Link>
            <button
              type="button"
              className="au-btn brand"
              disabled={!confirmed || !canDraw}
              onClick={() => void handleConfirm()}
            >
              Confirm in your wallet{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div style={{ display: 'grid', gap: 24 }}>
          <h1 className="au-h1">Confirm in your wallet</h1>
          <div className="au-card au-tx" style={{ paddingTop: 8, paddingBottom: 8 }}>
            <div className={`row ${txStage >= 1 ? 'done' : 'now'}`}>
              <span className="dot"><IconCheck /></span>
              <div>
                <div className="t">Approve the advance</div>
                <div className="d">Sign in your Varial wallet</div>
              </div>
              <span className="h">{txStage >= 1 && txHash ? `${txHash.slice(0, 8)}…` : ''}</span>
            </div>
            <div className={`row ${txStage >= 2 ? 'done' : txStage === 1 ? 'now' : ''}`}>
              <span className="dot"><IconCheck /></span>
              <div>
                <div className="t">Money sent to your wallet</div>
                <div className="d">Usually under a minute</div>
              </div>
              <span className="h">{txStage >= 2 && txHash ? `${txHash.slice(0, 8)}…` : ''}</span>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="au-card" style={{ display: 'grid', gap: 24, justifyItems: 'start', padding: 40 }}>
          <span
            style={{
              width: 56,
              height: 56,
              display: 'grid',
              placeItems: 'center',
              background: 'var(--positive-tint)',
              color: 'var(--positive)',
            }}
          >
            <IconCheckCircle size="s32" />
          </span>
          <div className="au-stat">
            <span className="au-label">Paid to your wallet</span>
            <div className="v hero">
              {fmtMoney(advanceUsdt)}
              <small>USDT</small>
            </div>
            <span className="sub" style={{ maxWidth: 460 }}>
              You can now pay {invoice.seller_ref || 'your carrier'}. We’ll remind you before{' '}
              {humanCustomerLabel(invoice.shipper_id)}’s payment is due on {formatDateShort(dueMs)}.
            </span>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link href="/invoices" className="au-btn primary">
              Back to invoices{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </Link>
            {txHash && (
              <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer" className="au-btn secondary">
                View on the blockchain <IconExternal size="s14" />
              </a>
            )}
          </div>
        </div>
      )}
    </OriginatorShell>
  );
}
