'use client';

import { useEffect, useState } from 'react';
import {
  ActionResult, Amount, Card, EmptyState, errorMessage, Input, Label, NextStep, performAction,
  PoolBadge, PoolSelect, Button, Select, SelectContent, SelectItem, SelectTrigger,
  SelectValue, StatBand, StatusBadge, TableSection, Tabs,
  TabsContent, TabsList, TabsTrigger, useWallet, type PoolOption, type TxArg,
} from '@audacity/ui';
import { MultisigAdmin } from './multisig.tsx';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Invoice = {
  id: string;
  pool: string;
  invoice_number: string;
  shipper_id: string;
  status: string;
  face_value: string;
  face_value_local: string;
  doc_hash: string;
  due_date: string;
};

type FxQuote = {
  rate: number;
  source: string;
  fetchedAt: string;
  note: string;
  stale?: boolean;
};
type PoolConfig = {
  advance_rate_bps?: string; discount_rate_bps?: string;
};
type KycRow = { wallet: string; status: string; updated_at: string };
type RequestRow = {
  id: string; tranche: string; kind: string; amount: string;
  filled: string; status: string; day: string;
};

function toUnits(value: string): string | null {
  if (!/^\d+(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const padded = fraction.padEnd(7, '0').slice(0, 7);
  return (BigInt(whole) * 10_000_000n + BigInt(padded)).toString();
}

export function AdminConsole({
  pools,
  invoices,
  registry,
  factory,
  ops,
  admin,
  network,
  indexerLag,
}: {
  pools: PoolOption[];
  invoices: Invoice[];
  registry: string;
  factory: string;
  ops: string;
  admin: string;
  network: string;
  indexerLag: number;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools.find((p) => !p.deprecated)?.address ?? pools[0]?.address ?? '');
  const [rate, setRate] = useState('1500');
  const [quote, setQuote] = useState<FxQuote | null>(null);
  const [customRate, setCustomRate] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rateStatus, setRateStatus] = useState('Loading live rate');
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [nairaReceived, setNairaReceived] = useState('');
  const [assignments, setAssignments] = useState<Array<{ pool: string; originator: string }>>([]);
  const [assignOriginator, setAssignOriginator] = useState('');
  const [assignPool, setAssignPool] = useState('');
  const [payInvoiceId, setPayInvoiceId] = useState('');
  const [poolConfig, setPoolConfig] = useState<PoolConfig | null>(null);
  const [kycRows, setKycRows] = useState<KycRow[]>([]);
  const [whitelistMap, setWhitelistMap] = useState<Record<string, boolean>>({});
  const [selectedWallets, setSelectedWallets] = useState<string[]>([]);
  const [allRequests, setAllRequests] = useState<RequestRow[]>([]);
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const response = await fetch(`${API_URL}/fx-rate`, { cache: 'no-store' });
        const result = await response.json() as FxQuote & { error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
        setQuote(result);
        if (!customRate) setRate(String(result.rate));
        const time = result.fetchedAt.slice(11, 16);
        setRateStatus(`${result.stale ? 'Stale rate' : 'Live rate'}: ${result.source}, ${time} UTC.`);
      } catch (error) {
        if (!cancelled) setRateStatus(`Live rate unavailable. ${errorMessage(error)}`);
      }
    }
    void refresh();
    const timer = paused ? undefined : setInterval(() => { void refresh(); }, 60_000);
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [paused, customRate]);

  useEffect(() => {
    let cancelled = false;
    if (!pool) return;
    void Promise.all([
      fetch(`${API_URL}/pool-config?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' }),
      fetch(`${API_URL}/requests?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' }),
    ]).then(async ([cfgRes, reqRes]) => {
      if (cancelled) return;
      if (cfgRes.ok) setPoolConfig(await cfgRes.json() as PoolConfig);
      if (reqRes.ok) setAllRequests(await reqRes.json() as RequestRow[]);
    }).catch(() => { if (!cancelled) { setPoolConfig(null); setAllRequests([]); } });
    return () => { cancelled = true; };
  }, [pool]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`${API_URL}/kyc`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok || cancelled) return [];
        return await response.json() as KycRow[];
      })
      .then(async (rows) => {
        if (cancelled || !pool) return;
        setKycRows(rows);
        const entries = await Promise.all(rows.map(async (row) => {
          const res = await fetch(`${API_URL}/whitelist?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(row.wallet)}`, { cache: 'no-store' });
          const body = res.ok ? await res.json() as { allowed?: boolean } : {};
          return [row.wallet, Boolean(body.allowed)] as const;
        }));
        if (!cancelled) setWhitelistMap(Object.fromEntries(entries));
      })
      .catch(() => { if (!cancelled) { setKycRows([]); setWhitelistMap({}); } });
    return () => { cancelled = true; };
  }, [pool]);

  async function refreshAssignments() {
    const response = await fetch(`${API_URL}/originator-pools`, { cache: 'no-store' });
    if (response.ok) {
      setAssignments(await response.json() as Array<{ pool: string; originator: string }>);
    }
  }

  useEffect(() => { void refreshAssignments(); }, []);

  const wrongWallet = Boolean(wallet.address && ops && wallet.address !== ops);
  const selected = invoices.find((i) => String(i.id) === selectedId);

  async function run(contract: string, method: string, args: TxArg[], label: string) {
    setResultHash('');
    if (wrongWallet) { setMessage(`Switch to the ops wallet (${ops.slice(0, 8)}…) first.`); return; }
    if (!contract) { setMessage(`Unable to ${label}. No pool is configured.`); return; }
    try {
      setMessage(`Building ${label} transaction…`);
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setResultHash(result.hash ?? '');
      setMessage(`${label} submitted${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
    } catch (error) {
      setMessage(`Unable to ${label}. ${errorMessage(error)}`);
    }
  }

  const review = invoices.filter((i) => i.status === 'Registered' || i.status === 'Verified');
  const visible = showAll ? invoices : review;
  const poolByAddress = new Map(pools.map((p) => [p.address, p]));
  const nextVerify = review.find((i) => i.status === 'Registered');
  const nowSeconds = Math.floor(Date.now() / 1000);
  const dueDays = (invoice: Invoice) => Math.floor((Number(invoice.due_date ?? 0) - nowSeconds) / 86_400);
  const dueLabel = (invoice: Invoice) => {
    const days = dueDays(invoice);
    return days < 0 ? `${Math.abs(days)} days past` : `in ${days} days`;
  };
  const passedAgo = (timestamp: string) => {
    const days = Math.floor((Date.now() - Number(timestamp)) / 86_400_000);
    return days <= 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
  };
  const paymentInvoice = invoices.find((i) => String(i.id) === payInvoiceId) ?? selected;
  const face = paymentInvoice ? Number(paymentInvoice.face_value) / 10_000_000 : 0;
  const advanceRate = poolConfig?.advance_rate_bps ? Number(poolConfig.advance_rate_bps) / 10_000 : 0.85;
  const discountRate = poolConfig?.discount_rate_bps ? Number(poolConfig.discount_rate_bps) / 10_000 : 0.12;
  const received = Number(nairaReceived) / Number(rate || 1) || 0;
  const advance = face * advanceRate;
  const incomeCap = advance * discountRate * 30 / 365;
  const principalPaid = Math.min(received, advance);
  const incomePaid = Math.min(Math.max(0, received - principalPaid), incomeCap);
  const servicingPaid = Math.min(Math.max(0, received - principalPaid - incomePaid), face * 0.01);
  const protocolPaid = Math.min(Math.max(0, received - principalPaid - incomePaid - servicingPaid), face * 0.005);
  const holdbackPaid = Math.max(0, received - principalPaid - incomePaid - servicingPaid - protocolPaid);
  const usdtAmount = toUnits((received).toFixed(7));

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <NextStep
        sentence={nextVerify
          ? `Invoice ${nextVerify.id} is registered and needs document verification.`
          : 'All caught up. No invoices are waiting for review.'}
        reason={nextVerify
          ? 'Check the uploaded document, then confirm the live rate and sign with the ops wallet.'
          : 'New registered invoices will appear in the review table automatically.'}
        action={nextVerify ? (
          <Button
            variant="primary"
            disabled={wrongWallet || !Number(rate)}
            onClick={() => void run(registry, 'verify', [
              { type: 'u64', value: nextVerify.id },
              { type: 'i128', value: rate },
            ], `verify invoice ${nextVerify.id}`)}
          >
            Verify invoice {nextVerify.id}
          </Button>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Nothing to do right now.</span>
        )}
      />
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') || message.startsWith('Switch') ? 'error' : message.includes('submitted') ? 'success' : 'info'}
        hash={resultHash}
      />

      <StatBand
        title="Pool operations"
        description="What needs your attention before any signature is made."
        stats={[
          { label: 'Waiting review', value: review.length },
          { label: 'Registered', value: invoices.filter((i) => i.status === 'Registered').length },
          { label: 'Funded', value: invoices.filter((i) => i.status === 'Funded').length },
          { label: 'Late / defaulted', value: invoices.filter((i) => i.status === 'Late' || i.status === 'Defaulted').length },
        ]}
      />

      <Card title="Pool context">
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 8px' }}>
          Used for whitelisting, epoch close and admin multisig. Invoice actions use the pool shown on the invoice.
        </p>
        <PoolSelect pools={pools} value={pool} onChange={setPool} />
      </Card>

      <TableSection
        title="Invoices to review"
        description="Registered and verified invoices waiting for ops."
      >
        <Tabs value={showAll ? 'all' : 'queue'} onValueChange={(v) => { if (v !== null) setShowAll(v === 'all'); }}>
          <TabsList>
            <TabsTrigger value="queue">Review queue</TabsTrigger>
            <TabsTrigger value="all">All invoices</TabsTrigger>
          </TabsList>
          <TabsContent value={showAll ? 'all' : 'queue'}>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '8px 0 14px' }}>
          {showAll ? 'All indexed invoices.' : 'Registered and verified invoices waiting for ops.'}
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>
              {['ID', 'Customer', 'Pool', 'Status', 'USDT value', 'Fingerprint', 'Action'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '8px 10px', background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {visible.map((i) => {
                const p = poolByAddress.get(i.pool);
                return (
                  <tr key={i.id}>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', fontVariantNumeric: 'tabular-nums' }}>
                      {i.id}
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>{i.shipper_id}</td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                      <PoolBadge
                        label={p?.label ?? i.pool.slice(0, 8)}
                        address={i.pool}
                        deprecated={p?.deprecated ?? false}
                      />
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}><StatusBadge status={i.status} /></td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}><Amount value={i.face_value} /></td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                      <span title={i.doc_hash}>{i.doc_hash.slice(0, 10)}…</span>
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Button
                          disabled={wrongWallet || i.status !== 'Registered' || !Number(rate)}
                          onClick={() => void run(registry, 'verify', [
                            { type: 'u64', value: i.id },
                            { type: 'i128', value: rate },
                          ], `verify invoice ${i.id}`)}
                        >Verify invoice</Button>
                        <Button onClick={() => setSelectedId(String(i.id))}>Select for risk</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr><td colSpan={7} style={{ padding: 12 }}>
                  <EmptyState title="Nothing in this view" hint={showAll ? 'No indexed invoices yet.' : 'No registered or verified invoices waiting for review.'} />
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
          </TabsContent>
        </Tabs>
      </TableSection>

      <Card title="Exchange rate">
        <div className="ui-form">
          <Label htmlFor="fx-rate">NGN per USDT</Label>
          <Input
            id="fx-rate"
            value={rate}
            onChange={(e) => { setRate(e.target.value); setCustomRate(true); }}
            aria-describedby="fx-rate-help"
          />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: customRate ? 'var(--warning-text)' : 'var(--success-text)' }}>
              {customRate ? 'Custom rate' : 'Live rate'}
            </span>
            {customRate && <Button variant="ghost" onClick={() => { setCustomRate(false); if (quote) setRate(String(quote.rate)); }}>Use live rate again</Button>}
            <Button variant="ghost" onClick={() => setPaused((v) => !v)}>{paused ? 'Resume live updates' : 'Pause live updates'}</Button>
          </div>
          <p id="fx-rate-help" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
            {rateStatus}{quote ? ` ${quote.note}.` : ''} Ops reviews this rate and signs it with the verify transaction.
          </p>
        </div>
      </Card>

      <section className="border-t pt-8">
        <h2 className="text-[24px] font-bold tracking-tight">Collections and defaults</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          The shipper pays the bank account in naira. Convert it to USDT and post it. The waterfall pays the pool first.
        </p>
        <div className="mt-4">
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] tracking-wider text-muted-foreground uppercase">
                    <th className="px-3 py-2 text-left font-medium">Invoice</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                    <th className="px-3 py-2 text-left font-medium">Due</th>
                    <th className="px-3 py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.filter((i) => i.status === 'Funded' || i.status === 'Late').map((i) => (
                    <tr key={i.id} className="border-t">
                      <td className="px-3 py-2">
                        <span className="font-medium">{i.invoice_number}</span>
                        <span className="block text-[11px] text-muted-foreground tabular-nums">
                          ₦{Math.round(Number(i.face_value_local) / 10_000_000).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-3 py-2"><StatusBadge status={i.status} /></td>
                      <td className="px-3 py-2 text-muted-foreground">{dueLabel(i)}</td>
                      <td className="px-3 py-2 text-right">
                        {i.status === 'Funded' && dueDays(i) <= -30 && (
                          <Button disabled={wrongWallet} onClick={() => void run(i.pool, 'mark_late', [{ type: 'u64', value: i.id }], `flag invoice ${i.id} late`)}>Mark late</Button>
                        )}
                        {i.status === 'Late' && dueDays(i) <= -90 && (
                          <Button variant="danger" disabled={wrongWallet} onClick={() => void run(i.pool, 'mark_default', [{ type: 'u64', value: i.id }], `flag invoice ${i.id} defaulted`)}>Mark default</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!invoices.some((i) => i.status === 'Funded' || i.status === 'Late') && (
                    <tr><td colSpan={4} className="px-3 py-4"><EmptyState title="Nothing to collect" hint="Funded and late invoices appear here." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </section>

      <section className="border-t pt-8">
        <h2 className="text-[24px] font-bold tracking-tight">Whitelist wallets that passed KYC</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Only whitelisted wallets can hold pool shares. Pick several and whitelist them in one batch.
        </p>
        <div className="mt-4">
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] tracking-wider text-muted-foreground uppercase">
                    <th className="w-10 px-3 py-2" />
                    <th className="px-3 py-2 text-left font-medium">Wallet</th>
                    <th className="px-3 py-2 text-left font-medium">KYC passed</th>
                    <th className="px-3 py-2 text-left font-medium">Onchain</th>
                  </tr>
                </thead>
                <tbody>
                  {kycRows.map((row) => (
                    <tr key={row.wallet} className="border-t">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.wallet.slice(0, 8)}`}
                          checked={selectedWallets.includes(row.wallet)}
                          onChange={(e) => setSelectedWallets((prev) => e.target.checked
                            ? [...prev, row.wallet] : prev.filter((w) => w !== row.wallet))}
                        />
                      </td>
                      <td className="px-3 py-2 font-medium tabular-nums">{row.wallet.slice(0, 8)}…{row.wallet.slice(-4)}</td>
                      <td className="px-3 py-2 text-muted-foreground">{passedAgo(row.updated_at)}</td>
                      <td className="px-3 py-2">{whitelistMap[row.wallet] ? 'Whitelisted' : 'Not whitelisted'}</td>
                    </tr>
                  ))}
                  {!kycRows.length && (
                    <tr><td colSpan={4} className="px-3 py-4"><EmptyState title="No KYC-passed wallets" hint="Wallets appear here after identity approval." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                disabled={wrongWallet || !selectedWallets.length}
                onClick={() => void run(pool, 'whitelist', [{ type: 'address[]', value: selectedWallets.join(',') }], 'whitelist wallets')}
              >Whitelist selected</Button>
              <Button
                variant="danger"
                disabled={wrongWallet || !selectedWallets.length}
                onClick={() => void run(pool, 'unwhitelist', [{ type: 'address[]', value: selectedWallets.join(',') }], 'remove wallets')}
              >Remove selected</Button>
            </div>
          </Card>
        </div>
      </section>

      <section className="border-t pt-8">
        <h2 className="text-[24px] font-bold tracking-tight">Close the epoch</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Closing runs six steps in a fixed order, so income and losses reach both tranches before anyone deposits or withdraws.
        </p>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <Card>
            <ol className="space-y-3 text-sm">
              {[
                'Accrue discount income on performing invoices',
                'Apply write-downs from defaults this epoch',
                'Accrue senior yield and recompute tranche values',
                'Price both share tokens',
                'Settle deposit requests at the new price',
                'Settle withdrawal requests from free cash, oldest first',
              ].map((step, i) => (
                <li key={step} className="flex gap-3 border-b pb-3 last:border-0 last:pb-0">
                  <span className="text-xs font-semibold text-muted-foreground tabular-nums">0{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <Button className="mt-5" variant="primary" disabled={wrongWallet} onClick={() => void run(pool, 'close_epoch', [], 'close epoch')}>Close epoch</Button>
          </Card>
          <Card>
            <h3 className="text-sm font-semibold">Requests waiting</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] tracking-wider text-muted-foreground uppercase">
                    <th className="px-3 py-2 text-left font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Amount (USDT)</th>
                    <th className="px-3 py-2 text-right font-medium">Queued</th>
                  </tr>
                </thead>
                <tbody>
                  {allRequests.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="px-3 py-2">{r.kind === 'deposit' ? 'Deposit' : 'Withdraw'}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{Math.round(Number(r.amount) / 10_000_000).toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">Ledger {r.day}</td>
                    </tr>
                  ))}
                  {!allRequests.length && (
                    <tr><td colSpan={3} className="px-3 py-4"><EmptyState title="No requests waiting" hint="Deposits and withdrawals appear here until epoch close." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">
              Withdrawals settle from free cash, oldest first. Unfilled requests roll to the next epoch.
            </p>
          </Card>
        </div>
      </section>

      <Card title="Post a payment">
        <div className="ui-form">
          <Label>Invoice</Label>
          <Select value={payInvoiceId} onValueChange={(v) => { if (v) setPayInvoiceId(v); }}>
            <SelectTrigger aria-label="Invoice to post payment for" className="w-full max-w-[420px]">
              <SelectValue>
                {paymentInvoice ? `${paymentInvoice.invoice_number} — ${paymentInvoice.status}` : 'Choose an invoice'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {invoices.filter((i) => i.status === 'Funded' || i.status === 'Late').map((i) => (
                <SelectItem key={i.id} value={String(i.id)}>{i.invoice_number} — {i.status}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="naira-received">Naira received</Label>
              <Input id="naira-received" value={nairaReceived} onChange={(e) => setNairaReceived(e.target.value)} inputMode="decimal" placeholder="12800000" />
            </div>
            <div>
              <Label htmlFor="payment-rate">Rate at conversion (₦ per USDT)</Label>
              <Input id="payment-rate" value={rate} onChange={(e) => { setRate(e.target.value); setCustomRate(true); }} inputMode="decimal" />
            </div>
          </div>
          {paymentInvoice && received > 0 && (
            <div className="rounded-lg border bg-muted/30 p-4 text-xs">
              <p className="font-medium">Posts {received.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT against a face value of {face.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT.</p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                <li>Pool principal: {principalPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT</li>
                <li>Pool income: {incomePaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT</li>
                <li>Servicing fee: {servicingPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT</li>
                <li>Protocol fee: {protocolPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT</li>
                <li>Holdback to seller: {holdbackPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT</li>
              </ul>
            </div>
          )}
          <Button
            variant="primary"
            disabled={wrongWallet || !paymentInvoice || !usdtAmount || Number(usdtAmount) <= 0}
            onClick={() => {
              if (!paymentInvoice || !usdtAmount || Number(usdtAmount) <= 0) return;
              void run(paymentInvoice.pool, 'post_repayment', [
                { type: 'u64', value: paymentInvoice.id },
                { type: 'i128', value: usdtAmount },
                { type: 'string', value: 'ops-posted' },
              ], `post repayment for invoice ${paymentInvoice.invoice_number}`);
            }}
          >Post to the pool</Button>
        </div>
      </Card>

      <Card title="Originator pool assignments">
        <p className="mb-3 text-xs text-muted-foreground">
          Each pool belongs to one originator. The originator app reads this after the wallet connects.
        </p>
        <div className="ui-form">
          <Label htmlFor="assign-originator">Originator wallet</Label>
          <Input
            id="assign-originator"
            value={assignOriginator}
            onChange={(e) => setAssignOriginator(e.target.value)}
            placeholder="G…"
          />
          <Label>Pool</Label>
          <Select value={assignPool} onValueChange={(v) => { if (v) setAssignPool(v); }}>
            <SelectTrigger aria-label="Pool to assign" className="w-full max-w-[420px]">
              <SelectValue>{pools.find((p) => p.address === assignPool)?.label ?? 'Choose a pool'}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {pools.filter((p) => !p.deprecated).map((p) => (
                <SelectItem key={p.address} value={p.address}>{p.label} ({p.address.slice(0, 8)}…)</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            disabled={!assignOriginator || !assignPool}
            onClick={async () => {
              await fetch(`${API_URL}/originator-pools`, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ pool: assignPool, originator: assignOriginator }),
              });
              await refreshAssignments();
              setAssignOriginator('');
            }}
          >Assign pool</Button>
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] tracking-wider text-muted-foreground uppercase">
                <th className="px-3 py-2 text-left font-medium">Originator</th>
                <th className="px-3 py-2 text-left font-medium">Pool</th>
                <th className="px-3 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => (
                <tr key={a.pool} className="border-t">
                  <td className="px-3 py-2 tabular-nums">{a.originator.slice(0, 8)}…{a.originator.slice(-4)}</td>
                  <td className="px-3 py-2">{poolByAddress.get(a.pool)?.label ?? a.pool.slice(0, 8)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button variant="ghost" onClick={async () => {
                      await fetch(`${API_URL}/originator-pools`, {
                        method: 'DELETE', headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ pool: a.pool }),
                      });
                      await refreshAssignments();
                    }}>Remove</Button>
                  </td>
                </tr>
              ))}
              {!assignments.length && (
                <tr><td colSpan={3} className="px-3 py-4"><EmptyState title="No assignments yet" hint="Assign a pool to an originator above." /></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Admin multisig (two signatures)">
        <MultisigAdmin pool={pool} registry={registry} factory={factory} admin={admin} />
      </Card>
    </div>
  );
}
