'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconFileText,
  IconPlus,
  apiJson,
  errorMessage,
  explorerTxUrl,
  fmtMoney,
  getReceivablesApiUrl,
  performAction,
  toNum,
  txStageButtonLabel,
  useTxProgress,
  useWallet,
  type ApiCarrier,
  type ApiInvoice,
  type TxArg,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

function makeInvoiceRef(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TRK-${ymd}-${suffix}`;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function computeBundleHash(hashes: string[]): Promise<string> {
  const clean = hashes.filter((h) => /^[a-f0-9]{64}$/i.test(h)).map((h) => h.toLowerCase()).sort();
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  const bytes = new TextEncoder().encode(clean.join(':'));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function OrgAddView() {
  const wallet = useWallet();
  const tx = useTxProgress();
  const { config, assignedPools, defaultPool, fxRate, refresh } = useOriginator();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [carrier, setCarrier] = useState('Trucki');
  const [customer, setCustomer] = useState('SHIP-A');
  const [invoiceNumber, setInvoiceNumber] = useState(() => makeInvoiceRef());
  const [poolAddress, setPoolAddress] = useState('');
  const [nairaAmount, setNairaAmount] = useState(72_200_000);
  const [rawAmount, setRawAmount] = useState('72,200,000');
  const [deliveredOn, setDeliveredOn] = useState(() => addDaysIso(0));
  const [dueBy, setDueBy] = useState(() => addDaysIso(30));
  const [fromCity, setFromCity] = useState('Lagos');
  const [toCity, setToCity] = useState('Kano');

  // Documents
  const [d1Name, setD1Name] = useState('');
  const [d2Name, setD2Name] = useState('');
  const [d3Name, setD3Name] = useState('');
  const [uploadedDocIds, setUploadedDocIds] = useState<number[]>([]);
  const [docHashes, setDocHashes] = useState<Partial<Record<'d1' | 'd2' | 'd3', string>>>({});
  const [savedCarriers, setSavedCarriers] = useState<ApiCarrier[]>([]);
  const [docHash, setDocHash] = useState('');
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [docErr, setDocErr] = useState('');

  const fileRef1 = useRef<HTMLInputElement>(null);
  const fileRef2 = useRef<HTMLInputElement>(null);
  const fileRef3 = useRef<HTMLInputElement>(null);

  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [txHash, setTxHash] = useState('');

  useEffect(() => {
    if (!poolAddress || !assignedPools.some((p) => p.address === poolAddress)) {
      if (defaultPool?.address) setPoolAddress(defaultPool.address);
    }
  }, [poolAddress, assignedPools, defaultPool?.address]);

  const selectedPool = assignedPools.find((p) => p.address === poolAddress) ?? defaultPool;
  const approvedShippers = selectedPool?.config?.approved_shippers?.length
    ? selectedPool.config.approved_shippers
    : ['SHIP-A', 'SHIP-B', 'SHIP-C'];
  const advRate = toNum(selectedPool?.config?.advance_rate_bps, 8500) / 10_000;
  const minTenorDays = toNum(selectedPool?.config?.min_tenor_days, config?.poolRules?.minTenorDays ?? 30) || 30;
  const maxTenorDays = toNum(selectedPool?.config?.max_tenor_days, config?.poolRules?.maxTenorDays ?? 90) || 90;
  const deliveredMs = Date.parse(deliveredOn);
  const dueMs = Date.parse(dueBy);
  const tenorDays = Number.isFinite(deliveredMs) && Number.isFinite(dueMs)
    ? Math.round((dueMs - deliveredMs) / 86_400_000)
    : Number.NaN;
  const tenorErr = !Number.isFinite(tenorDays)
    ? 'Enter valid delivery and due dates.'
    : tenorDays < minTenorDays || tenorDays > maxTenorDays
      ? `Must be between ${minTenorDays} and ${maxTenorDays} days after delivery (currently ${tenorDays} days).`
      : '';

  const usdt = nairaAmount / (fxRate || 1444);
  const maxAdvance = usdt * advRate;

  function onAmountChange(e: React.ChangeEvent<HTMLInputElement>) {
    const digits = e.target.value.replace(/[^0-9]/g, '');
    const num = parseInt(digits || '0', 10);
    setNairaAmount(num);
    setRawAmount(num ? num.toLocaleString('en-US') : '');
  }

  useEffect(() => {
    const origin = wallet.address ?? config?.originator ?? '';
    const qs = origin ? `?originator=${encodeURIComponent(origin)}` : '';
    apiJson<ApiCarrier[]>(`/carriers${qs}`)
      .then((rows) => setSavedCarriers(rows))
      .catch(() => setSavedCarriers([]));
  }, [wallet.address, config?.originator]);

  async function handleFileSelect(key: 'd1' | 'd2' | 'd3', file: File | null) {
    if (!file) return;
    setUploadingKey(key);
    setDocErr('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (const b of bytes) binary += String.fromCharCode(b);
      const docType = key === 'd1' ? 'invoice' : key === 'd2' ? 'delivery_note' : 'signoff';
      const apiUrl = getReceivablesApiUrl();
      const res = await fetch(`${apiUrl}/documents`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          docType,
          fileName: file.name,
          mime: file.type || 'application/octet-stream',
          contentBase64: btoa(binary),
          uploadedBy: wallet.address ?? config?.originator ?? 'originator',
        }),
      });
      const json = await res.json() as { id?: number | string; sha256?: string; error?: string };
      if (!res.ok || !json.sha256) throw new Error(json.error ?? `Upload failed (${res.status})`);
      if (json.id && Number.isFinite(Number(json.id))) {
        setUploadedDocIds((prev) => Array.from(new Set([...prev, Number(json.id)])));
      }
      const nextHashes = { ...docHashes, [key]: json.sha256 };
      setDocHashes(nextHashes);
      const bundle = await computeBundleHash(Object.values(nextHashes).filter((v): v is string => Boolean(v)));
      setDocHash(bundle || json.sha256);
      if (key === 'd1') setD1Name(file.name);
      else if (key === 'd2') setD2Name(file.name);
      else setD3Name(file.name);
    } catch (e) {
      setDocErr(errorMessage(e));
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSubmit() {
    if (!confirmed || !config?.registry || !selectedPool) return;
    setSubmitting(true);
    setSubmitErr('');
    try {
      const source = wallet.address ?? await wallet.connect();
      const issueSec = Math.floor(Date.parse(deliveredOn) / 1000) || Math.floor(Date.now() / 1000);
      const dueSec = Math.floor(Date.parse(dueBy) / 1000) || (issueSec + 30 * 86_400);
      const args: TxArg[] = [
        { type: 'address', value: selectedPool.address },
        { type: 'address', value: source },
        { type: 'string', value: carrier.trim() || 'Trucki' },
        { type: 'string', value: customer.trim() },
        { type: 'string', value: invoiceNumber.trim() },
        { type: 'i128', value: String(nairaAmount) },
        { type: 'u64', value: String(issueSec) },
        { type: 'u64', value: String(dueSec) },
        { type: 'bytes32', value: docHash },
      ];
      const res = await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: config.registry,
        method: 'register',
        args,
        sign: wallet.sign,
      });
      setTxHash(res.hash ?? '');
      if (uploadedDocIds.length > 0 || docHash) {
        const invNum = invoiceNumber.trim();
        const idsToLink = [...uploadedDocIds];
        const hashToLink = docHash;
        void (async () => {
          for (let attempt = 0; attempt < 4; attempt += 1) {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 1500));
            const list = await apiJson<ApiInvoice[]>('/invoices?limit=200').catch(() => []);
            const match = list.find(
              (inv) => inv.invoice_number === invNum || (hashToLink && inv.doc_hash === hashToLink),
            );
            if (!match) continue;
            await fetch(`${getReceivablesApiUrl()}/documents/link`, {
              method: 'PATCH',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                invoiceId: Number(match.id),
                documentIds: idsToLink,
                docHash: hashToLink,
              }),
            }).catch(() => {});
            break;
          }
        })();
      }
      setStep(4);
      refresh();
    } catch (e) {
      setSubmitErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setStep(1);
    setInvoiceNumber(makeInvoiceRef());
    setD1Name('');
    setD2Name('');
    setD3Name('');
    setUploadedDocIds([]);
    setDocHashes({});
    setDocHash('');
    setConfirmed(false);
    setSubmitErr('');
    setTxHash('');
  }

  const stCls = (i: number) => (step === i ? 'on' : step > i ? 'done' : '');
  const docCount = [d1Name, d2Name, d3Name].filter(Boolean).length;
  const cantStep2 = !(d1Name && d2Name && docHash);

  const docRows: Array<{
    key: 'd1' | 'd2' | 'd3';
    title: string;
    optional?: boolean;
    hint: string;
    fileName: string;
    inputRef: React.RefObject<HTMLInputElement | null>;
  }> = [
    {
      key: 'd1',
      title: 'The invoice',
      hint: 'A PDF or photo of the invoice you sent the customer.',
      fileName: d1Name,
      inputRef: fileRef1,
    },
    {
      key: 'd2',
      title: 'Proof of delivery',
      hint: 'A signed waybill or delivery note.',
      fileName: d2Name,
      inputRef: fileRef2,
    },
    {
      key: 'd3',
      title: 'Customer’s purchase order',
      optional: true,
      hint: 'Helps us check faster.',
      fileName: d3Name,
      inputRef: fileRef3,
    },
  ];

  return (
    <OriginatorShell active="invoices" maxWidth={1080}>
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

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'center', marginTop: -16 }}>
        <h1 className="au-h1">Add an invoice</h1>
        <div className="au-steps">
          <span className={`s ${stCls(1)}`}><span className="n">1</span>Details</span>
          <span className="sep" />
          <span className={`s ${stCls(2)}`}><span className="n">2</span>Documents</span>
          <span className="sep" />
          <span className={`s ${stCls(3)}`}><span className="n">3</span>Review</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start' }}>
        <div className="au-card" style={{ flex: '3 1 520px', minWidth: 0, padding: 32, display: 'grid', gap: 24 }}>
          {step === 1 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, alignItems: 'start' }}>
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Carrier</span>
                  <span className="au-input">
                    <input
                      list="saved-carriers-list"
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      placeholder="Haulage company"
                    />
                    <datalist id="saved-carriers-list">
                      {savedCarriers.map((c) => (
                        <option key={String(c.id)} value={c.name} />
                      ))}
                    </datalist>
                  </span>
                  <span className="help">The haulage company that made the delivery.</span>
                </label>

                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Customer</span>
                  <span className="au-input">
                    <select
                      value={customer}
                      onChange={(e) => setCustomer(e.target.value)}
                      style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent', color: 'var(--ink)' }}
                    >
                      {approvedShippers.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </span>
                  <span className="help">Who owes the money (approved shippers).</span>
                </label>

                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Invoice number</span>
                  <span className="au-input">
                    <input className="data" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
                  </span>
                </label>

                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Pool</span>
                  <span className="au-input">
                    <select
                      value={poolAddress}
                      onChange={(e) => setPoolAddress(e.target.value)}
                      style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent', color: 'var(--ink)' }}
                    >
                      {assignedPools.map((p) => (
                        <option key={p.address} value={p.address}>{p.name}</option>
                      ))}
                    </select>
                  </span>
                </label>
              </div>

              <div className="au-field">
                <label htmlFor="amt" className="au-label plain" style={{ color: 'var(--ink-2)' }}>
                  Invoice amount
                </label>
                <div className="au-input au-amount">
                  <span style={{ fontSize: 28, fontWeight: 300, color: 'var(--ink-3)' }}>₦</span>
                  <input id="amt" className="num" value={rawAmount} onChange={onAmountChange} inputMode="decimal" />
                </div>
                <span className="help">
                  ≈ {fmtMoney(usdt)} USDT at today’s rate of ₦{fmtMoney(fxRate, 0)}. You can draw up to {Math.round(advRate * 100)}%: {fmtMoney(maxAdvance)} USDT.
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, alignItems: 'start' }}>
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Delivered on</span>
                  <span className="au-input">
                    <input type="date" value={deliveredOn} onChange={(e) => setDeliveredOn(e.target.value)} />
                  </span>
                </label>
                <label className={`au-field ${tenorErr ? 'error' : ''}`}>
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Customer pays by</span>
                  <span className="au-input">
                    <input type="date" value={dueBy} onChange={(e) => setDueBy(e.target.value)} />
                  </span>
                  <span className="help">
                    {tenorErr || `Must be between ${minTenorDays} and ${maxTenorDays} days after delivery.`}
                  </span>
                </label>
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>From</span>
                  <span className="au-input">
                    <input value={fromCity} onChange={(e) => setFromCity(e.target.value)} />
                  </span>
                </label>
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>To</span>
                  <span className="au-input">
                    <input value={toCity} onChange={(e) => setToCity(e.target.value)} />
                  </span>
                </label>
              </div>

              <div>
                <button
                  type="button"
                  className="au-btn primary"
                  disabled={!invoiceNumber.trim() || nairaAmount <= 0 || Boolean(tenorErr)}
                  onClick={() => setStep(2)}
                >
                  Continue{' '}
                  <span className="ic">
                    <IconArrowRight />
                  </span>
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'grid', gap: 6 }}>
                <h2 className="au-h2">Add the documents</h2>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)' }}>
                  Our team checks these before the invoice can be funded. Clear photos or PDFs are fine.
                </p>
              </div>

              <div>
                {docRows.map((row) => (
                  <div
                    key={row.key}
                    style={{
                      display: 'flex',
                      gap: 12,
                      alignItems: 'center',
                      padding: '14px 0',
                      borderBottom: '1px solid var(--line)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ color: 'var(--ink-3)' }}>
                      <IconFileText />
                    </span>
                    <span style={{ flex: 1, display: 'grid', minWidth: 200 }}>
                      <span style={{ fontWeight: 500 }}>
                        {row.title}{' '}
                        {row.optional && (
                          <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
                        )}
                      </span>
                      <span style={{ fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
                        {row.fileName ? `${row.fileName} · hashed` : row.hint}
                      </span>
                    </span>
                    <input
                      ref={row.inputRef}
                      type="file"
                      style={{ display: 'none' }}
                      onChange={(e) => void handleFileSelect(row.key, e.target.files?.[0] ?? null)}
                    />
                    {row.fileName ? (
                      <span className="au-chip positive">Added</span>
                    ) : (
                      <button
                        type="button"
                        className="au-btn secondary sm"
                        disabled={uploadingKey === row.key}
                        onClick={() => row.inputRef.current?.click()}
                      >
                        <IconPlus size="s14" /> {uploadingKey === row.key ? 'Hashing…' : 'Add file'}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {docHash && (
                <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  Bundle fingerprint ({docCount} file{docCount === 1 ? '' : 's'}):{' '}
                  <span className="data" style={{ color: 'var(--ink)' }}>{docHash.slice(0, 20)}…</span>
                </div>
              )}

              {docErr && (
                <div className="au-banner negative">
                  <span>{docErr}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button type="button" className="au-btn secondary" onClick={() => setStep(1)}>
                  Back
                </button>
                <button
                  type="button"
                  className="au-btn primary"
                  disabled={cantStep2}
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
            <div style={{ display: 'grid', gap: 20 }}>
              <h2 className="au-h2">Check and send</h2>
              <div style={{ display: 'grid' }}>
                <div className="au-kv"><span>Carrier</span><span>{carrier}</span></div>
                <div className="au-kv"><span>Customer</span><span>{customer}</span></div>
                <div className="au-kv"><span>Invoice</span><span>{invoiceNumber} · ₦{rawAmount}</span></div>
                <div className="au-kv"><span>Delivery</span><span>{fromCity} → {toCity}, {deliveredOn}</span></div>
                <div className="au-kv"><span>Customer pays by</span><span>{dueBy}</span></div>
                <div className="au-kv" style={{ borderBottom: 0 }}><span>Documents</span><span>{docCount} added</span></div>
              </div>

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
                  This delivery has been completed and the invoice hasn’t been sold or funded anywhere else.
                </span>
              </button>

              {submitErr && (
                <div className="au-banner negative">
                  <span>{submitErr}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button type="button" className="au-btn secondary" onClick={() => setStep(2)}>
                  Back
                </button>
                <button
                  type="button"
                  className="au-btn primary"
                  disabled={!confirmed || submitting}
                  onClick={() => void handleSubmit()}
                >
                  {submitting ? txStageButtonLabel(tx?.stage, 'Preparing…') : 'Send for checking'}{' '}
                  <span className="ic">
                    <IconArrowRight />
                  </span>
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div style={{ display: 'grid', gap: 20, justifyItems: 'start' }}>
              <span
                style={{
                  width: 56,
                  height: 56,
                  display: 'grid',
                  placeItems: 'center',
                  background: 'var(--brand-tint)',
                  color: 'var(--brand)',
                }}
              >
                <IconClock size="s32" />
              </span>
              <div style={{ display: 'grid', gap: 8 }}>
                <h2 className="au-h1">Sent for checking</h2>
                <p style={{ margin: 0, color: 'var(--ink-2)', maxWidth: 460 }}>
                  Our team will check {invoiceNumber} and its documents, usually within one working day. We’ll let you know when you can draw the advance.
                </p>
              </div>
              {txHash && (
                <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
                  View registration on Stellar Expert ({txHash.slice(0, 10)}…)
                </a>
              )}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Link href="/invoices" className="au-btn primary">
                  Go to invoices{' '}
                  <span className="ic">
                    <IconArrowRight />
                  </span>
                </Link>
                <button type="button" className="au-btn ghost" onClick={resetForm}>
                  Add another invoice
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="au-card quiet" style={{ flex: '2 1 280px', display: 'grid', gap: 16 }}>
          <div className="au-stat">
            <span className="au-label brand">You could draw</span>
            <div className="v lg">
              {fmtMoney(maxAdvance)}
              <small>USDT</small>
            </div>
            <span className="sub">{Math.round(advRate * 100)}% of the invoice, once it’s checked</span>
          </div>
          <div style={{ display: 'grid' }}>
            <div className="au-kv"><span>Invoice in USDT</span><span>{fmtMoney(usdt)}</span></div>
            <div className="au-kv"><span>Rate today</span><span>₦{fmtMoney(fxRate, 0)} per USDT</span></div>
            <div className="au-kv" style={{ borderBottom: 0 }}><span>Checking takes</span><span>About 1 working day</span></div>
          </div>
        </div>
      </div>
    </OriginatorShell>
  );
}
