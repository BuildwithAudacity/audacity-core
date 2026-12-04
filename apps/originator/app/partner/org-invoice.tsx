'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconArrowRight,
  IconExternal,
  IconFileText,
  apiJson,
  documentDownloadUrl,
  fmtMoney,
  formatDateShort,
  fromUnits,
  humanCustomerLabel,
  toNum,
  unixToMs,
  type ApiDocument,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

export function OrgInvoiceView() {
  const searchParams = useSearchParams();
  const idParam = searchParams.get('id');
  const { invoices, pools, fxRate } = useOriginator();

  const invoice =
    invoices.find((i) => String(i.id) === idParam) ??
    invoices.find((i) => i.status === 'Verified') ??
    invoices[0] ??
    null;

  const [docs, setDocs] = useState<ApiDocument[]>([]);
  const invoiceIdStr = invoice ? String(invoice.id) : '';
  const invoiceDocHash = invoice?.doc_hash ?? '';

  useEffect(() => {
    let cancelled = false;
    if (!invoiceIdStr) { setDocs([]); return; }
    const qs = new URLSearchParams({ invoiceId: invoiceIdStr });
    if (invoiceDocHash && /^[a-f0-9]{64}$/i.test(invoiceDocHash)) qs.set('docHash', invoiceDocHash);
    apiJson<ApiDocument[]>(`/documents?${qs.toString()}`)
      .then((rows) => { if (!cancelled) setDocs(rows); })
      .catch(() => { if (!cancelled) setDocs([]); });
    return () => { cancelled = true; };
  }, [invoiceIdStr, invoiceDocHash]);

  if (!invoice) {
    return (
      <OriginatorShell active="invoices">
        <Link href="/invoices" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', color: 'var(--ink-3)', textDecoration: 'none', fontSize: 13 }}>
          <IconArrowLeft size="s14" /> Invoices
        </Link>
        <div className="au-card">Loading invoice…</div>
      </OriginatorShell>
    );
  }

  const pool = pools.find((p) => p.address === invoice.pool) ?? pools[0];
  const invNum = invoice.invoice_number || `INV-${invoice.id}`;
  const rate = toNum(invoice.fx_rate, 0) > 0 ? toNum(invoice.fx_rate) : fxRate;
  const faceUsdt = fromUnits(invoice.face_value) || (toNum(invoice.face_value_local, 0) / rate);
  const naira = toNum(invoice.face_value_local, 0) || faceUsdt * rate;
  const advRate = toNum(pool?.config?.advance_rate_bps, 8500) / 10_000;
  const discRate = toNum(pool?.config?.discount_rate_bps, 1200) / 10_000;
  const servRate = toNum(pool?.config?.servicing_fee_bps, 100) / 10_000;
  const protRate = toNum(pool?.config?.protocol_fee_bps, 50) / 10_000;

  const advanceUsdt = fromUnits(invoice.advance) || faceUsdt * advRate;
  const issueMs = unixToMs(invoice.issue_date);
  const dueMs = unixToMs(invoice.due_date);
  const tenorDays = issueMs && dueMs ? Math.max(1, Math.round((dueMs - issueMs) / 86_400_000)) : 30;
  const poolFee = (advanceUsdt * discRate * tenorDays) / 365;
  const servAndProt = faceUsdt * (servRate + protRate);
  const holdback = Math.max(0, faceUsdt - advanceUsdt - poolFee - servAndProt);

  const isReady = invoice.status === 'Verified';
  const isRejected = invoice.status === 'Rejected';
  const statusMap: Record<string, { label: string; chip: string }> = {
    Registered: { label: 'Being checked', chip: '' },
    Verified: { label: 'Ready to draw', chip: 'brand' },
    Funded: { label: 'Paid out', chip: 'brand' },
    Repaid: { label: 'Repaid', chip: 'positive' },
    Late: { label: 'Late', chip: 'warning' },
    Defaulted: { label: 'Not repaid', chip: 'negative' },
    Rejected: { label: 'Returned', chip: 'negative' },
  };
  const st = statusMap[invoice.status] ?? { label: invoice.status, chip: '' };

  // Progress stage index: 0=Rejected, 1=Registered, 2=Verified, 3=Funded/Late/Defaulted, 5=Repaid
  const stage =
    invoice.status === 'Rejected'
      ? 0
      : invoice.status === 'Repaid'
        ? 5
        : invoice.status === 'Funded' || invoice.status === 'Late' || invoice.status === 'Defaulted'
          ? 3
          : invoice.status === 'Verified'
            ? 2
            : 1;

  const progressSteps = [
    { title: 'Added', sub: formatDateShort(issueMs), state: 'done' },
    {
      title: isRejected ? 'Returned by Audacity' : 'Checked by Audacity',
      sub: isRejected ? 'Rejected onchain — submit a corrected invoice' : stage >= 2 ? `FX rate ₦${fmtMoney(rate, 0)}` : 'Waiting for ops review',
      state: isRejected ? 'todo' : stage >= 2 ? 'done' : stage === 1 ? 'now' : 'todo',
    },
    { title: 'Advance paid out', sub: stage >= 3 ? `${fmtMoney(advanceUsdt)} USDT drawn` : isReady ? 'Ready when you are' : isRejected ? 'Not eligible' : 'After check', state: stage >= 3 ? 'done' : stage === 2 ? 'now' : 'todo' },
    { title: 'Customer pays', sub: `Due by ${formatDateShort(dueMs)}`, state: stage >= 5 ? 'done' : stage === 3 ? 'now' : 'todo' },
    { title: 'Settled', sub: stage >= 5 ? 'Repaid to pool' : invoice.status === 'Defaulted' ? 'Written off — recovery only' : 'The rest comes back to you', state: stage >= 5 ? 'done' : 'todo' },
  ];

  return (
    <OriginatorShell active="invoices">
      <Link
        href="/invoices"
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
        <IconArrowLeft size="s14" /> Invoices
      </Link>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -16 }}>
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className={`au-chip ${st.chip}`}>{st.label}</span>
            <span className="data" style={{ color: 'var(--ink-3)' }}>{pool?.name ?? 'Freight Pool I'}</span>
          </div>
          <h1 className="au-h1">
            {invNum} · {invoice.seller_ref || 'Carrier'}
          </h1>
        </div>
        {isReady && (
          <Link href={`/draw?id=${encodeURIComponent(String(invoice.id))}`} className="au-btn primary">
            Draw {fmtMoney(advanceUsdt)} USDT{' '}
            <span className="ic">
              <IconArrowRight />
            </span>
          </Link>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div style={{ flex: '2 1 560px', display: 'grid', gap: 24, minWidth: 0 }}>
          <div className="au-card" style={{ display: 'grid', gap: 24 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
              <div className="au-stat">
                <span className="au-label">Invoice amount</span>
                <div className="v lg">₦{fmtMoney(naira, 0)}</div>
                <span className="sub">≈ {fmtMoney(faceUsdt)} USDT at ₦{fmtMoney(rate, 0)}</span>
              </div>
              <div className="au-stat">
                <span className="au-label brand">
                  {stage >= 3 ? 'Advance paid out' : 'You can draw now'}
                </span>
                <div className="v lg">
                  {fmtMoney(advanceUsdt)}
                  <small>USDT</small>
                </div>
                <span className="sub">{Math.round(advRate * 100)}% of the invoice</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 32px' }}>
              <div className="au-kv"><span>Carrier</span><span>{invoice.seller_ref || 'Carrier'}</span></div>
              <div className="au-kv"><span>Customer</span><span>{humanCustomerLabel(invoice.shipper_id)}</span></div>
              <div className="au-kv"><span>Tenor</span><span>{tenorDays} days</span></div>
              <div className="au-kv"><span>Issued on</span><span>{formatDateShort(issueMs)}</span></div>
              <div className="au-kv"><span>Customer pays by</span><span>{formatDateShort(dueMs)}</span></div>
              <div className="au-kv"><span>Pool</span><span>{pool?.name ?? 'Freight Pool I'}</span></div>
            </div>
          </div>

          <div className="au-card" style={{ display: 'grid', gap: 16 }}>
            <h2 className="au-h2">When the customer pays</h2>
            <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
              Estimate if {humanCustomerLabel(invoice.shipper_id)} pays the full invoice in {tenorDays} days. Your customer pays in naira into Audacity’s collection account as usual.
            </p>
            <div style={{ display: 'flex', height: 12, gap: 2 }}>
              <div style={{ flex: advanceUsdt, background: 'var(--brand)' }} />
              <div style={{ flex: poolFee, minWidth: 5, background: 'var(--navy)' }} />
              <div style={{ flex: servAndProt, minWidth: 5, background: 'var(--ink-3)' }} />
              <div style={{ flex: holdback, background: 'var(--freight)' }} />
            </div>
            <div style={{ display: 'grid' }}>
              <div className="au-kv"><span>Pays back the advance</span><span>{fmtMoney(advanceUsdt)} USDT</span></div>
              <div className="au-kv"><span>Pool’s fee ({tenorDays} days)</span><span>{fmtMoney(poolFee)} USDT</span></div>
              <div className="au-kv"><span>Servicing and platform fees</span><span>{fmtMoney(servAndProt)} USDT</span></div>
              <div className="au-kv" style={{ borderBottom: 0 }}>
                <span style={{ color: 'var(--ink)', fontWeight: 500 }}>Comes back to you</span>
                <span style={{ fontWeight: 500 }}>{fmtMoney(holdback)} USDT</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ flex: '1 1 320px', display: 'grid', gap: 24, alignContent: 'start' }}>
          <div className="au-card" style={{ display: 'grid', gap: 8 }}>
            <h2 className="au-h2" style={{ marginBottom: 12 }}>Progress</h2>
            {progressSteps.map((ps) => (
              <div key={ps.title} style={{ display: 'grid', gridTemplateColumns: '16px 1fr', gap: 12, paddingBottom: 18 }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    marginTop: 4,
                    background: ps.state === 'done' ? 'var(--brand)' : 'var(--surface-0)',
                    border: `2px solid ${ps.state === 'todo' ? 'var(--line-strong)' : 'var(--brand)'}`,
                  }}
                />
                <span style={{ display: 'grid' }}>
                  <span style={{ fontWeight: 500, color: ps.state === 'todo' ? 'var(--ink-3)' : 'var(--ink)' }}>
                    {ps.title}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{ps.sub}</span>
                </span>
              </div>
            ))}
          </div>

          <div className="au-card" style={{ display: 'grid', gap: 4 }}>
            <h2 className="au-h2" style={{ marginBottom: 8 }}>Documents</h2>
            {docs.filter((d) => d.has_content).length > 0 ? (
              docs.filter((d) => d.has_content).map((d) => (
                <div key={String(d.id)} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                  <span style={{ color: 'var(--ink-3)' }}><IconFileText /></span>
                  <span style={{ flex: 1, fontSize: 13 }}>{d.filename || d.object_key}</span>
                  <a
                    href={documentDownloadUrl(d.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="au-btn ghost sm"
                  >
                    View <IconExternal size="s14" />
                  </a>
                </div>
              ))
            ) : (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ color: 'var(--ink-3)' }}><IconFileText /></span>
                <span style={{ flex: 1, fontSize: 13 }}>Invoice {invNum}.pdf</span>
                <span className={`au-chip ${stage >= 2 ? 'positive' : ''}`}>{stage >= 2 ? 'Checked' : 'Recorded'}</span>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0' }}>
              <span style={{ color: 'var(--ink-3)' }}><IconFileText /></span>
              <span style={{ flex: 1, fontSize: 12, color: 'var(--ink-3)' }} className="data">
                SHA-256: {invoice.doc_hash ? `${invoice.doc_hash.slice(0, 14)}…` : '—'}
              </span>
              <span className="au-chip outline">Onchain</span>
            </div>
          </div>
        </div>
      </div>
    </OriginatorShell>
  );
}
