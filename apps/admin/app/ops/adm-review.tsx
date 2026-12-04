'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconArrowRight,
  IconCheck,
  IconExternal,
  IconFileText,
  IconInfo,
  IconShieldCheck,
  apiJson,
  documentDownloadUrl,
  errorMessage,
  fmtMoney,
  formatDateShort,
  fromUnits,
  getReceivablesApiUrl,
  humanCustomerLabel,
  performAction,
  toNum,
  txStageButtonLabel,
  unixToMs,
  useTxProgress,
  useWallet,
  type ApiDocument,
} from '@audacity/ui';
import { AdminShell } from './admin-shell.tsx';
import { useAdmin } from './admin-context.tsx';

const CHECKLIST = [
  'The invoice matches the proof of delivery',
  'The customer is on the approved list',
  'This customer stays under the pool concentration cap',
  'The due date is within 90 days',
];

export function AdmReviewView() {
  const wallet = useWallet();
  const tx = useTxProgress();
  const { config, selectedPool, invoices, fxRate, fxPaused, refresh, silentRefresh } = useAdmin();

  // Live background poll every 10s while not actively signing so newly submitted invoices pop in automatically
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      silentRefresh();
    }, 10_000);
    return () => clearInterval(timer);
  }, [silentRefresh]);

  const [tab, setTab] = useState<'queue' | 'all'>('queue');
  const [selectedId, setSelectedId] = useState<string>('');
  const [checks, setChecks] = useState<Record<string, Record<number, boolean>>>({});
  const [localDecision, setLocalDecision] = useState<Record<string, 'ok' | 'back'>>({});
  const [signing, setSigning] = useState(false);
  const [txErr, setTxErr] = useState('');
  const [docs, setDocs] = useState<ApiDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);

  const sorted = useMemo(
    () => invoices
      .filter((i) => !selectedPool || i.pool === selectedPool.address)
      .sort((a, b) => toNum(b.id, 0) - toNum(a.id, 0)),
    [invoices, selectedPool],
  );
  const toCheck = useMemo(
    () => sorted.filter((i) => i.status === 'Registered' && !localDecision[String(i.id)]),
    [sorted, localDecision],
  );
  const queueList = tab === 'queue'
    ? sorted.filter((i) => i.status === 'Registered' || Boolean(localDecision[String(i.id)]))
    : sorted;
  const effectiveList = queueList.length > 0 ? queueList : sorted;

  const cur = effectiveList.find((i) => String(i.id) === selectedId) ?? effectiveList[0] ?? null;
  const curId = cur ? String(cur.id) : '';
  const curDocHash = cur?.doc_hash ?? '';
  const curDecision = localDecision[curId];

  useEffect(() => {
    let cancelled = false;
    if (!curId) { setDocs([]); return; }
    setDocsLoading(true);
    const qs = new URLSearchParams();
    qs.set('invoiceId', curId);
    if (curDocHash && /^[a-f0-9]{64}$/i.test(curDocHash)) qs.set('docHash', curDocHash);
    apiJson<ApiDocument[]>(`/documents?${qs.toString()}`)
      .then((rows) => { if (!cancelled) setDocs(rows); })
      .catch(() => { if (!cancelled) setDocs([]); })
      .finally(() => { if (!cancelled) setDocsLoading(false); });
    return () => { cancelled = true; };
  }, [curId, curDocHash]);
  const curChecks = checks[curId] ?? {};
  const allChecked = CHECKLIST.every((_, idx) => Boolean(curChecks[idx]));
  const canVerify = Boolean(cur && cur.status === 'Registered' && !curDecision);

  function toggleCheck(idx: number) {
    if (!cur || !canVerify) return;
    setChecks((prev) => ({
      ...prev,
      [curId]: { ...(prev[curId] ?? {}), [idx]: !prev[curId]?.[idx] },
    }));
  }

  async function handleApprove() {
    if (!cur || !allChecked || !config?.registry) return;
    setSigning(true);
    setTxErr('');
    try {
      const source = wallet.address ?? await wallet.connect();
      await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: config.registry,
        method: 'verify',
        args: [
          { type: 'u64', value: String(cur.id) },
          { type: 'i128', value: String(Math.round(fxRate)) },
        ],
        sign: wallet.sign,
      });
      setLocalDecision((prev) => ({ ...prev, [curId]: 'ok' }));
      refresh();
    } catch (e) {
      setTxErr(errorMessage(e));
    } finally {
      setSigning(false);
    }
  }

  async function handleSendBack() {
    if (!cur || !config?.registry) return;
    setSigning(true);
    setTxErr('');
    try {
      const source = wallet.address ?? await wallet.connect();
      await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: config.registry,
        method: 'reject',
        args: [{ type: 'u64', value: String(cur.id) }],
        sign: wallet.sign,
      });
      setLocalDecision((prev) => ({ ...prev, [curId]: 'back' }));
      refresh();
    } catch (e) {
      setTxErr(errorMessage(e));
    } finally {
      setSigning(false);
    }
  }

  function stateOf(inv: typeof sorted[number]): { label: string; chip: string } {
    const d = localDecision[String(inv.id)];
    if (d === 'ok' || inv.status === 'Verified') return { label: 'Checked', chip: 'positive' };
    if (d === 'back' || inv.status === 'Rejected') return { label: 'Sent back', chip: 'warning' };
    if (inv.status === 'Registered') return { label: 'To check', chip: '' };
    if (inv.status === 'Funded') return { label: 'Paid out', chip: 'brand' };
    if (inv.status === 'Repaid') return { label: 'Repaid', chip: 'positive' };
    if (inv.status === 'Late') return { label: 'Late', chip: 'warning' };
    if (inv.status === 'Defaulted') return { label: 'Not repaid', chip: 'negative' };
    return { label: inv.status, chip: '' };
  }

  const advRate = toNum(selectedPool?.config?.advance_rate_bps, 8500) / 10_000;
  const curRate = cur && toNum(cur.fx_rate, 0) > 0 ? toNum(cur.fx_rate) : fxRate;
  const curUsdt = cur ? (fromUnits(cur.face_value) || toNum(cur.face_value_local, 0) / curRate) : 0;
  const curNaira = cur ? (toNum(cur.face_value_local, 0) || curUsdt * curRate) : 0;
  const curAdv = curUsdt * advRate;
  const curState = cur ? stateOf(cur) : { label: 'To check', chip: '' };

  return (
    <AdminShell active="review">
      <div style={{ display: 'grid', gap: 6 }}>
        <h1 className="au-h1">Invoices to check</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          Check each invoice before partners can draw money against it. Checks are done by hand for now; automatic checks are coming.
        </p>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <div className="au-card" style={{ flex: '1 1 320px', padding: 8, display: 'grid', gap: 4, minWidth: 0 }}>
          <div className="au-seg" style={{ margin: 8, width: 'max-content' }}>
            <button type="button" className={tab === 'queue' ? 'on' : ''} onClick={() => setTab('queue')}>
              To check · {toCheck.length}
            </button>
            <button type="button" className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
              All invoices
            </button>
          </div>

          {effectiveList.length === 0 ? (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--ink-3)' }}>No invoices found.</div>
          ) : (
            effectiveList.slice(0, 14).map((q) => {
              const st = stateOf(q);
              const qUsdt = fromUnits(q.face_value) || (toNum(q.face_value_local, 0) / fxRate);
              const isSelected = cur?.id === q.id;
              return (
                <button
                  key={String(q.id)}
                  type="button"
                  onClick={() => { setSelectedId(String(q.id)); setTxErr(''); }}
                  style={{
                    display: 'grid',
                    gap: 4,
                    textAlign: 'left',
                    padding: '14px 16px',
                    border: 0,
                    borderRadius: 4,
                    background: isSelected ? '#EEF2FD' : 'transparent',
                    font: 'inherit',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <span style={{ fontWeight: 600 }}>{q.invoice_number || `INV-${q.id}`}</span>
                    <span className={`au-chip ${st.chip}`}>{st.label}</span>
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--ink-2)' }}>
                    {q.seller_ref || 'Partner'} · {fmtMoney(qUsdt)} USDT
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                    Due {formatDateShort(unixToMs(q.due_date))}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="au-card" style={{ flex: '2 1 560px', minWidth: 0, display: 'grid', gap: 24 }}>
          {!cur ? (
            <div style={{ color: 'var(--ink-3)' }}>Select an invoice to review.</div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ display: 'grid', gap: 6 }}>
                  <span className="au-label freight">{cur.seller_ref || 'Partner'}</span>
                  <h2 className="au-h1" style={{ fontSize: 24 }}>
                    {cur.invoice_number || `INV-${cur.id}`}
                  </h2>
                </div>
                <span className={`au-chip ${curState.chip}`}>{curState.label}</span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
                <div className="au-stat">
                  <span className="au-label">Invoice amount</span>
                  <div className="v lg">₦{fmtMoney(curNaira, 0)}</div>
                  <span className="sub">= {fmtMoney(curUsdt)} USDT at ₦{fmtMoney(curRate, 0)}</span>
                </div>
                <div className="au-stat">
                  <span className="au-label brand">Partner can draw</span>
                  <div className="v lg">
                    {fmtMoney(curAdv)}
                    <small>USDT</small>
                  </div>
                  <span className="sub">85%</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 32px' }}>
                <div className="au-kv"><span>Carrier</span><span>{cur.seller_ref || 'Carrier'}</span></div>
                <div className="au-kv"><span>Customer</span><span>{humanCustomerLabel(cur.shipper_id)}</span></div>
                <div className="au-kv"><span>Document hash</span><span className="data">{cur.doc_hash ? `${cur.doc_hash.slice(0, 12)}…` : '—'}</span></div>
                <div className="au-kv"><span>Customer pays by</span><span>{formatDateShort(unixToMs(cur.due_date))}</span></div>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                <span className="au-label">Documents</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {([
                    ['invoice', 'Invoice'],
                    ['delivery_note', 'Proof of delivery'],
                    ['signoff', 'Purchase order'],
                  ] as const).map(([kind, label]) => {
                    const matched = docs.find((d) =>
                      d.doc_type === kind
                      || (kind === 'invoice' && !d.doc_type && docs.length === 1),
                    );
                    const canOpen = Boolean(matched && matched.has_content);
                    if (canOpen && matched) {
                      return (
                        <a
                          key={kind}
                          href={documentDownloadUrl(matched.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="au-btn secondary sm"
                        >
                          <IconFileText size="s14" /> {label}
                          <IconExternal size="s14" />
                        </a>
                      );
                    }
                    return (
                      <button
                        key={kind}
                        type="button"
                        className="au-btn secondary sm"
                        disabled
                        title={docsLoading ? 'Checking uploaded files…' : 'File not uploaded for this invoice'}
                      >
                        <IconFileText size="s14" /> {label}
                      </button>
                    );
                  })}
                  {docs
                    .filter((d) => d.has_content && !['invoice', 'delivery_note', 'signoff'].includes(d.doc_type ?? '') && !(docs.length === 1 && !d.doc_type))
                    .map((d) => (
                      <a
                        key={String(d.id)}
                        href={documentDownloadUrl(d.id)}
                        target="_blank"
                        rel="noreferrer"
                        className="au-btn secondary sm"
                      >
                        <IconFileText size="s14" /> {d.filename || `File #${d.id}`}
                        <IconExternal size="s14" />
                      </a>
                    ))}
                </div>
                {docs.some((d) => d.has_content) ? (
                  <div className="au-banner positive">
                    <IconShieldCheck />
                    <span>
                      <b>{docs.filter((d) => d.has_content).length} uploaded file{docs.filter((d) => d.has_content).length === 1 ? '' : 's'} ready to inspect.</b> Click any enabled document above to open it.
                    </span>
                  </div>
                ) : (
                  <div className="au-banner positive">
                    <IconShieldCheck />
                    <span>
                      <b>No duplicate found.</b> Document hash recorded onchain; no binary file was uploaded for this invoice yet.
                    </span>
                  </div>
                )}
              </div>

              {fxPaused && canVerify && (
                <div className="au-banner warning">
                  <IconInfo />
                  <span>
                    <b>Exchange rate is paused.</b> Resume the live rate on Overview before approving invoices at the current FX rate.
                  </span>
                </div>
              )}

              <div style={{ display: 'grid', gap: 12 }}>
                <span className="au-label">Checklist</span>
                {CHECKLIST.map((label, idx) => {
                  const checked = !canVerify || Boolean(curChecks[idx]);
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`au-check ${checked ? 'on' : ''}`}
                      onClick={() => toggleCheck(idx)}
                      aria-pressed={checked}
                      style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', font: 'inherit' }}
                    >
                      <span className="box">
                        <IconCheck />
                      </span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {txErr && (
                <div className="au-banner negative">
                  <span>{txErr}</span>
                </div>
              )}

              {canVerify ? (
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', borderTop: '1px solid var(--line)', paddingTop: 20 }}>
                  <button type="button" className="au-btn secondary" disabled={signing} onClick={() => void handleSendBack()}>
                    {signing ? txStageButtonLabel(tx?.stage, 'Working…') : 'Send back to partner'}
                  </button>
                  <button
                    type="button"
                    className="au-btn brand"
                    disabled={!allChecked || signing || fxPaused}
                    onClick={() => void handleApprove()}
                  >
                    {signing ? txStageButtonLabel(tx?.stage, 'Working…') : 'Approve and sign'}{' '}
                    <span className="ic">
                      <IconArrowRight />
                    </span>
                  </button>
                </div>
              ) : (
                <div className={`au-banner ${curDecision === 'back' || cur.status === 'Rejected' ? 'warning' : 'positive'}`}>
                  <IconInfo />
                  <span>
                    {curDecision === 'back' || cur.status === 'Rejected'
                      ? 'Rejected onchain and sent back to the partner.'
                      : `Verified with rate ₦${fmtMoney(curRate, 0)} per USDT. Current status: ${curState.label}.`}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
