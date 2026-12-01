'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import {
  ActionResult, Button, ButtonGroup, errorMessage, Input, Label, performAction,
  Popover, PopoverContent, PopoverTrigger, Tabs, TabsContent,
  TabsList, TabsTrigger, useWallet, type PoolOption, type TxArg,
} from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const REFERENCE_PATTERN = /^[A-Z0-9-]{4,40}$/;
const DEFAULT_AMOUNT = '150000000';

/** A valid, readable reference that does not require the user to invent one. */
function makeReference(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TRK-${ymd}-${suffix}`;
}

type Step = 'details' | 'document' | 'review';

const STEPS: Array<{ value: Step; label: string }> = [
  { value: 'details', label: 'Invoice details' },
  { value: 'document', label: 'Document' },
  { value: 'review', label: 'Review' },
];

export function OriginatorActions({
  pools,
  registry,
  originator,
  rules,
  defaultPool,
  onDone,
}: {
  pools: PoolOption[];
  registry: string;
  originator: string;
  rules: { minTenorDays: number; maxTenorDays: number };
  defaultPool: string;
  onDone?: () => void;
}) {
  const wallet = useWallet();
  const [assignedPools, setAssignedPools] = useState<string[]>([]);

  // Resolve pools from the connected originator wallet, not a global list.
  useEffect(() => {
    let cancelled = false;
    if (!wallet.address) { setAssignedPools([]); return; }
    void fetch(`${API_URL}/config`, { cache: 'no-store' })
      .then((r) => r.ok ? r.json() as Promise<{ originatorPoolsByAddress?: Record<string, string[]> }> : null)
      .then((config) => {
        if (cancelled) return;
        setAssignedPools(config?.originatorPoolsByAddress?.[wallet.address!] ?? []);
      })
      .catch(() => { if (!cancelled) setAssignedPools([]); });
    return () => { cancelled = true; };
  }, [wallet.address]);

  const availablePools = pools.filter(
    (p) => !p.deprecated && (assignedPools.length === 0 || assignedPools.includes(p.address)),
  );
  const defaultWindow = Math.min(Math.max(45, rules.minTenorDays), rules.maxTenorDays);

  const [pool, setPool] = useState(
    (defaultPool && availablePools.some((p) => p.address === defaultPool) ? defaultPool : availablePools[0]?.address) ?? '',
  );
  const [faceLocal, setFaceLocal] = useState(DEFAULT_AMOUNT);
  const [shipper, setShipper] = useState('SHIP-A');
  const [number, setNumber] = useState(() => makeReference());
  const [issueDate, setIssueDate] = useState(() => Math.floor(Date.now() / 1000));
  const [windowDays, setWindowDays] = useState(() => defaultWindow);
  const [file, setFile] = useState<File | null>(null);
  const [docHash, setDocHash] = useState('');
  const [step, setStep] = useState<Step>('details');
  const [registered, setRegistered] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');

  useEffect(() => {
    if (assignedPools.length && !assignedPools.includes(pool)) setPool(assignedPools[0]);
  }, [assignedPools, pool]);

  const wrongWallet = Boolean(wallet.address && originator && wallet.address !== originator);
  const dueDate = String(issueDate + windowDays * 86400);
  const badTenor = windowDays < rules.minTenorDays || windowDays > rules.maxTenorDays;
  const validReference = REFERENCE_PATTERN.test(number);
  const selectedPool = pools.find((p) => p.address === pool);
  const validDays = [30, 45, 60, 90].filter((d) => d >= rules.minTenorDays && d <= rules.maxTenorDays);
  const detailsValid = shipper.trim().length > 0 && validReference && Number(faceLocal) > 0 && !badTenor;
  const canRegister = !wrongWallet && Boolean(registry && pool) && detailsValid && Boolean(docHash);

  async function run() {
    setResultHash('');
    if (wrongWallet) { setMessage('Switch to the originator wallet in Varial first.'); return; }
    if (!registry) { setMessage('Unable to register the invoice. No registry is configured.'); return; }
    try {
      setMessage('Building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const args: TxArg[] = [
        { type: 'address', value: pool },
        { type: 'address', value: source },
        { type: 'string', value: 'Trucki' },
        { type: 'string', value: shipper.trim() },
        { type: 'string', value: number },
        { type: 'i128', value: faceLocal },
        { type: 'u64', value: String(issueDate) },
        { type: 'u64', value: dueDate },
        { type: 'bytes32', value: docHash },
      ];
      const result = await performAction({ apiUrl: API_URL, source, contract: registry, method: 'register', args, sign: wallet.sign });
      setResultHash(result.hash ?? '');
      setMessage(`Invoice registered${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
      setRegistered(true);
    } catch (error) {
      setMessage(`Unable to register the invoice. ${errorMessage(error)}`);
    }
  }

  async function uploadDocument(selected: File | null = file) {
    if (!selected) return;
    setUploading(true);
    setDocHash('');
    try {
      const bytes = new Uint8Array(await selected.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const response = await fetch(`${API_URL}/documents`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fileName: selected.name,
          mime: selected.type || 'application/octet-stream',
          contentBase64: btoa(binary),
          uploadedBy: wallet.address ?? 'originator',
        }),
      });
      const result = await response.json() as { sha256?: string; linked?: boolean; error?: string };
      if (!response.ok || !result.sha256) throw new Error(result.error ?? `HTTP ${response.status}`);
      setDocHash(result.sha256);
      setMessage('');
    } catch (error) {
      setMessage(`Unable to compute the document fingerprint. ${errorMessage(error)}`);
    } finally {
      setUploading(false);
    }
  }

  function handleFile(next: File | null) {
    setFile(next);
    setDocHash('');
    setCopied(false);
    setMessage('');
    if (next) void uploadDocument(next);
  }

  async function copyHash() {
    try {
      await navigator.clipboard.writeText(docHash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch { setCopied(false); }
  }

  function reset() {
    setShipper('SHIP-A');
    setNumber(makeReference());
    setFaceLocal(DEFAULT_AMOUNT);
    setIssueDate(Math.floor(Date.now() / 1000));
    setWindowDays(() => defaultWindow);
    setFile(null);
    setDocHash('');
    setStep('details');
    setRegistered(false);
    setCopied(false);
    setMessage('');
    setResultHash('');
  }

  const issueLabel = new Date(issueDate * 1000).toISOString().slice(0, 10);
  const dueLabel = new Date(Number(dueDate) * 1000).toISOString().slice(0, 10);
  const stepIndex = STEPS.findIndex((item) => item.value === step);

  if (registered) {
    return (
      <div className="grid gap-3">
        <ActionResult message={message} tone="success" hash={resultHash} />
        <p className="text-xs text-muted-foreground">
          {number} is waiting for ops to check the document and confirm the exchange rate.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => { reset(); onDone?.(); }}>Done</Button>
          <Button variant="outline" onClick={reset}>Register another invoice</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-8">
      <Tabs value={step} onValueChange={(next) => { if (next) setStep(next as Step); }}>
        <TabsList
          variant="line"
          className="relative mb-8 h-auto w-full justify-between gap-0 bg-transparent p-0"
        >
          <span className="pointer-events-none absolute top-1 right-[16.67%] left-[16.67%] h-0.5 bg-border" />
          <span
            className="pointer-events-none absolute top-1 left-[16.67%] h-0.5 bg-primary transition-all duration-500 ease-out"
            style={{ width: `${(stepIndex / (STEPS.length - 1)) * 66.66}%` }}
          />
          {STEPS.map((item, index) => (
            <TabsTrigger
              key={item.value}
              value={item.value}
              disabled={item.value === 'document' ? !detailsValid : item.value === 'review' ? !detailsValid || !docHash : false}
              className="z-10 flex h-auto flex-col gap-2 bg-transparent px-2 py-0 after:hidden data-active:bg-transparent"
            >
              <span
                className={`flex size-8 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-300 ${
                  index < stepIndex
                    ? 'border-primary bg-primary text-primary-foreground'
                    : index === stepIndex
                      ? 'border-primary bg-primary text-primary-foreground ring-4 ring-primary/15'
                      : 'border-border bg-background text-muted-foreground'
                }`}
              >
                {index < stepIndex ? <Check className="size-4" /> : index + 1}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">{item.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        {step === 'details' && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
            {selectedPool && (
              <p style={{ fontSize: 13, margin: 0 }}>
                Your pool: <strong>{selectedPool.label}</strong> — {selectedPool.assetLabel ?? 'asset'}
              </p>
            )}
            <Popover open={poolOpen} onOpenChange={setPoolOpen}>
              <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
                Choose a pool
                <ChevronDown className="size-3.5" />
              </PopoverTrigger>
              <PopoverContent align="end" side="bottom" className="w-[420px] p-2">
                <p className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">Available pools</p>
                <div className="grid max-h-80 gap-1 overflow-y-auto">
                  {availablePools.map((option) => {
                    const selected = option.address === pool;
                    return (
                      <button
                        key={option.address}
                        type="button"
                        onClick={() => { setPool(option.address); setPoolOpen(false); }}
                        className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{option.label}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {option.assetLabel ?? 'asset'} · {option.address.slice(0, 8)}…
                          </span>
                        </span>
                        {selected && <Check className="size-4 shrink-0 text-primary" />}
                      </button>
                    );
                  })}
                  {!availablePools.length && (
                    <p className="px-2 py-3 text-xs text-muted-foreground">No pools are assigned to you yet.</p>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        )}
        {!availablePools.length && (
          <ActionResult tone="error" message="No pool is assigned to you. Ask admin to add one before registering invoices." />
        )}
        {wrongWallet && (
          <ActionResult
            tone="error"
            message={`Varial is connected to ${wallet.address?.slice(0, 8)}…, not the originator (${originator.slice(0, 8)}…). Use Switch account to change it.`}
          />
        )}

        <TabsContent value="details" className="grid gap-5 pt-8">
          <Label>Customer</Label>
          <Input value={shipper} onChange={(e) => setShipper(e.target.value)} />
          <p className="text-[11px] text-muted-foreground">The company that owes the invoice.</p>

          <Label>Invoice reference (from your document)</Label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Input
              value={number}
              onChange={(e) => setNumber(e.target.value.trim().toUpperCase())}
              className="flex-1"
            />
            <Button variant="ghost" onClick={() => setNumber(makeReference())}>New reference</Button>
          </div>
          <p style={{ fontSize: 11, margin: 0, color: validReference ? 'var(--text-secondary)' : 'var(--danger-text)' }}>
            Generated for you. Edit it if your document uses a different reference. Use 4–40 letters, numbers or hyphens.
          </p>

          <Label>Invoice amount (NGN)</Label>
          <Input value={faceLocal} onChange={(e) => setFaceLocal(e.target.value)} />

          <Label>When will your customer pay?</Label>
          <ButtonGroup>
            {validDays.map((days) => (
              <Button
                key={days}
                variant={windowDays === days ? 'primary' : 'outline'}
                onClick={() => setWindowDays(days)}
              >
                {days} days
              </Button>
            ))}
          </ButtonGroup>
          <p style={{ fontSize: 11, margin: 0, color: badTenor ? 'var(--danger-text)' : 'var(--text-secondary)' }}>
            Issued {issueLabel} → Due {dueLabel} ({windowDays} days). The pool accepts {rules.minTenorDays} to {rules.maxTenorDays} days.
          </p>
          <div className="flex justify-end pt-4">
            <Button variant="primary" disabled={!detailsValid} onClick={() => setStep('document')}>Continue to document</Button>
          </div>
        </TabsContent>

        <TabsContent value="document" className="grid gap-5 pt-8">
          <Label htmlFor="invoice-document">Invoice document</Label>
          <label
            htmlFor="invoice-document"
            className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-8 text-center hover:bg-muted/40"
          >
            <Input
              id="invoice-document"
              type="file"
              className="sr-only"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
            <span className="text-sm font-medium">{file ? file.name : 'Choose a file or drop it here'}</span>
            <span className="text-[11px] text-muted-foreground">PDF, image or document. We check its fingerprint automatically.</span>
          </label>
          {uploading && <p className="text-xs text-muted-foreground">Checking document…</p>}
          {docHash && (
            <div className="rounded-lg border bg-muted/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium">Document ready</span>
                <Button variant="ghost" size="sm" onClick={() => void copyHash()}>
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copied ? 'Copied' : 'Copy fingerprint'}
                </Button>
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">{docHash}</p>
            </div>
          )}
          <ActionResult message={message} />
          <div className="flex justify-between pt-4">
            <Button variant="ghost" onClick={() => setStep('details')}>Back</Button>
            <Button variant="primary" disabled={!docHash || uploading} onClick={() => setStep('review')}>Continue to review</Button>
          </div>
        </TabsContent>

        <TabsContent value="review" className="grid gap-5 pt-8">
          <dl className="grid gap-3 text-sm">
            {[
              ['Customer', shipper],
              ['Reference', number],
              ['Invoice amount', `${faceLocal} NGN`],
              ['Payment window', `${windowDays} days (due ${dueLabel})`],
              ['Pool', selectedPool?.label ?? '—'],
              ['Document', docHash ? 'Ready' : 'Not uploaded'],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b py-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Ops will check the document and confirm the exchange rate before you can draw an advance.
          </p>
          <ActionResult message={message} hash={resultHash} />
          <div className="flex justify-between pt-4">
            <Button variant="ghost" onClick={() => setStep('document')}>Back</Button>
            <Button variant="primary" disabled={!canRegister} onClick={() => void run()}>Register invoice</Button>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
