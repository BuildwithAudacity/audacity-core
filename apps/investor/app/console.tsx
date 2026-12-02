'use client';

import { useEffect, useState } from 'react';
import {
  ActionResult, Amount, Badge, Button, Card, DataTable, EmptyState, errorMessage, Input, Label, StatHint,
  NextStep, performAction, PoolSelect, Select, SelectContent, SelectItem, SelectTrigger,
  SelectValue, Tabs, TabsContent, TabsList, TabsTrigger, compactUsd, fromSmallestUnits,
  StatBand, toSmallestUnits, useWallet, VerifyIdentityButton, type PoolOption, type TxArg,
} from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Position = { tranche: string; shares: string };
type Vault = { address: string; tranche: string; symbol: string; name: string; decimals: number };
type InvestorRequest = {
  id: string; tranche: string; kind: string; amount: string;
  filled: string; status: string; day: string;
};
type Epoch = {
  epoch: string; pool_value: string; senior_value: string; junior_value: string;
  senior_price: string; junior_price: string;
};
type ActionTab = 'invest' | 'cash-out';
type Fx = { rate: number; source?: string; fetchedAt?: string };
type Stats = {
  funded: string; repaid: string; late: string; defaulted: string; funded_amount: string;
};
type PoolConfig = {
  senior_target_rate_bps?: string; min_junior_ratio_bps?: string; cycle_days?: number;
  advance_rate_bps?: string; discount_rate_bps?: string;
};
type EpochStatus = { estimatedNextAt?: string | null; lastCloseAt?: string | null; cycleDays?: number; note?: string };
type SampleInvoice = {
  id: string; invoice_number: string; face_value: string; issue_date: string; due_date: string;
};

function countdown(target?: string | null): string {
  if (!target) return '—';
  const seconds = Math.max(0, Math.floor((Date.parse(target) - Date.now()) / 1000));
  if (!seconds) return 'now';
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
}

export function InvestorConsole({
  pools,
  epochs,
  network,
  fx,
  stats,
  sampleInvoice,
  poolAsset,
}: {
  pools: PoolOption[];
  epochs: Epoch[];
  network: string;
  fx: Fx | null;
  stats: Stats | null;
  sampleInvoice: SampleInvoice | null;
  poolAsset: string;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools.find((p) => !p.deprecated)?.address ?? pools[0]?.address ?? '');
  const [tranche, setTranche] = useState<'Senior' | 'Junior'>('Senior');
  const [investAmount, setInvestAmount] = useState('1000');
  const [withdrawShares, setWithdrawShares] = useState('100');
  const [kycStatus, setKycStatus] = useState('Not checked');
  const [positions, setPositions] = useState<Position[]>([]);
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [requests, setRequests] = useState<InvestorRequest[]>([]);
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');
  const [actionTab, setActionTab] = useState<ActionTab>('invest');
  const [poolConfig, setPoolConfig] = useState<PoolConfig | null>(null);
  const [epochStatus, setEpochStatus] = useState<EpochStatus | null>(null);
  const [whitelisted, setWhitelisted] = useState<boolean | null>(null);
  const [mockBalance, setMockBalance] = useState<bigint>(0n);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      if (!wallet.address || !pool) return;
      try {
        const [posRes, reqRes, kycRes] = await Promise.all([
          fetch(`${API_URL}/positions?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address!)}`, { cache: 'no-store' }),
          fetch(`${API_URL}/requests?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address!)}`, { cache: 'no-store' }),
          fetch(`${API_URL}/kyc/${encodeURIComponent(wallet.address!)}`, { cache: 'no-store' }),
        ]);
        if (cancelled) return;
        if (posRes.ok) setPositions(await posRes.json() as Position[]);
        if (reqRes.ok) setRequests(await reqRes.json() as InvestorRequest[]);
        setKycStatus(kycRes.ok ? ((await kycRes.json() as { status?: string }).status ?? 'passed') : 'Not approved yet');
      } catch (error) {
        if (!cancelled) setMessage(`Unable to load investor data. ${errorMessage(error)}`);
      }
    }
    void refresh();
    return () => { cancelled = true; };
  }, [pool, wallet.address]);

  useEffect(() => {
    let cancelled = false;
    if (!pool) return;
    void fetch(`${API_URL}/vaults?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<Vault[]> : [])
      .then((data) => { if (!cancelled) setVaults(data); })
      .catch(() => { if (!cancelled) setVaults([]); });
    return () => { cancelled = true; };
  }, [pool]);

  useEffect(() => {
    let cancelled = false;
    if (!pool) return;
    void Promise.all([
      fetch(`${API_URL}/pool-config?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' }),
      fetch(`${API_URL}/epoch-status?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' }),
    ]).then(async ([cfgRes, statusRes]) => {
      if (cancelled) return;
      if (cfgRes.ok) setPoolConfig(await cfgRes.json() as PoolConfig);
      if (statusRes.ok) setEpochStatus(await statusRes.json() as EpochStatus);
    }).catch(() => { if (!cancelled) { setPoolConfig(null); setEpochStatus(null); } });
    return () => { cancelled = true; };
  }, [pool]);

  useEffect(() => {
    let cancelled = false;
    if (!wallet.address || !pool) { setWhitelisted(null); return; }
    void fetch(`${API_URL}/whitelist?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (cancelled) return;
        setWhitelisted(response.ok ? Boolean((await response.json() as { allowed?: boolean }).allowed) : null);
      })
      .catch(() => { if (!cancelled) setWhitelisted(null); });
    return () => { cancelled = true; };
  }, [pool, wallet.address]);

  async function run(method: string, args: TxArg[], label: string, refreshAfter = false) {
    setResultHash('');
    const before = refreshAfter ? JSON.stringify(requests) : '';
    try {
      setMessage(`Building ${label} transaction…`);
      const source = wallet.address ?? await wallet.connect();
      if (method === 'request_deposit') {
        const amount = BigInt(toSmallestUnits(investAmount) ?? '0');
        if (amount > mockBalance) {
          setMessage(`You have ${fromSmallestUnits(mockBalance, 2)} test USDT. Get test USDT first.`);
          return;
        }
      }
      const result = await performAction({ apiUrl: API_URL, source, contract: pool, method, args, sign: wallet.sign });
      setResultHash(result.hash ?? '');
      setMessage(`${label} submitted${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
      if (method === 'cancel_request' && wallet.address) {
        const id = String(args[0]?.value ?? '');
        await fetch(`${API_URL}/requests/cancel`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, pool, wallet: wallet.address }),
        }).catch(() => {});
        setRequests((prev) => prev.map((r) => r.id === id ? { ...r, status: 'cancelled' } : r));
        return;
      }
      if (refreshAfter && wallet.address) {
        const w = wallet.address;
        // Ingest runs in the background after submit; poll briefly so the
        // pending-request table updates without holding up the button.
        void (async () => {
          for (let attempt = 0; attempt < 15; attempt++) {
            const reqRes = await fetch(
              `${API_URL}/requests?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(w)}`,
              { cache: 'no-store' },
            );
            if (!reqRes.ok) return;
            const rows = await reqRes.json() as InvestorRequest[];
            if (JSON.stringify(rows) !== before) { setRequests(rows); return; }
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        })();
      }
    } catch (error) {
      setMessage(`Unable to ${label}. ${errorMessage(error)}`);
    }
  }

  async function getTestUsdt() {
    setResultHash('');
    try {
      const source = wallet.address ?? await wallet.connect();
      setMessage('Preparing your test wallet…');
      const funded = await fetch(`${API_URL}/faucet/fund`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: source }),
      });
      if (!funded.ok) throw new Error((await funded.json() as { error?: string }).error ?? 'funding failed');

      setMessage('Approve the trustline in Varial to receive mock USDT.');
      const built = await fetch(`${API_URL}/tx/build`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          source, contract: poolAsset, method: 'trust',
          args: [{ type: 'address', value: source }],
        }),
      });
      const xdr = await built.json() as { xdr?: string; networkPassphrase?: string; error?: string };
      if (!xdr.xdr || !xdr.networkPassphrase) throw new Error(xdr.error ?? 'could not build trustline');
      const signed = await wallet.sign(xdr.xdr, xdr.networkPassphrase);
      const submitted = await fetch(`${API_URL}/tx/submit`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-source': source },
        body: JSON.stringify({ signedXdr: signed }),
      });
      const submitResult = await submitted.json() as { status?: string; hash?: string; error?: string };
      if (!submitted.ok) throw new Error(submitResult.error ?? 'trustline transaction failed');

      setMessage('Minting 5,000 test USDT…');
      const mint = await fetch(`${API_URL}/faucet/mint`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: source }),
      });
      const mintResult = await mint.json() as { minted?: boolean; error?: string; hash?: string };
      if (!mint.ok) throw new Error(mintResult.error ?? 'mint failed');
      setResultHash(mintResult.hash ?? submitResult.hash ?? '');
      setMessage(mintResult.minted
        ? '5,000 test USDT added to your wallet. KYC and whitelisting are still required to invest.'
        : 'This wallet already received its test USDT.');
      const bal = await fetch(
        `${API_URL}/balance?wallet=${encodeURIComponent(source)}&asset=${encodeURIComponent(poolAsset)}`,
        { cache: 'no-store' },
      );
      if (bal.ok) setMockBalance(BigInt((await bal.json() as { balance?: string }).balance ?? '0'));
    } catch (error) {
      setMessage(`Unable to get test USDT. ${errorMessage(error)}`);
    }
  }

  useEffect(() => {
    let cancelled = false;
    if (!wallet.address || !poolAsset) { setMockBalance(0n); return; }
    void fetch(
      `${API_URL}/balance?wallet=${encodeURIComponent(wallet.address)}&asset=${encodeURIComponent(poolAsset)}`,
      { cache: 'no-store' },
    )
      .then((r) => r.ok ? r.json() as Promise<{ balance?: string }> : null)
      .then((data) => { if (!cancelled) setMockBalance(BigInt(data?.balance ?? '0')); })
      .catch(() => { if (!cancelled) setMockBalance(0n); });
    return () => { cancelled = true; };
  }, [wallet.address, poolAsset]);

  const kycApproved = kycStatus !== 'Not approved yet' && kycStatus !== 'Not checked';
  const hasShares = positions.length > 0;
  const nextTarget: ActionTab = hasShares ? 'cash-out' : 'invest';
  const poolLabel = pools.find((p) => p.address === pool)?.label ?? 'Selected pool';
  const latest = epochs[0];
  const targetYield = poolConfig?.senior_target_rate_bps
    ? Number(poolConfig.senior_target_rate_bps) / 100 : null;
  const juniorFloor = poolConfig?.min_junior_ratio_bps
    ? Number(poolConfig.min_junior_ratio_bps) / 100 : null;
  const cycleDays = epochStatus?.cycleDays ?? poolConfig?.cycle_days ?? null;

  // Illustrative waterfall built from a real repaid invoice and live pool settings.
  const face = sampleInvoice ? Number(sampleInvoice.face_value) / 10_000_000 : 0;
  const advanceRate = poolConfig?.advance_rate_bps ? Number(poolConfig.advance_rate_bps) / 10_000 : 0.85;
  const discountRate = poolConfig?.discount_rate_bps ? Number(poolConfig.discount_rate_bps) / 10_000 : 0.12;
  const days = sampleInvoice
    ? Math.max(0, (Number(sampleInvoice.due_date) - Number(sampleInvoice.issue_date)) / 86_400) : 0;
  const principal = face * advanceRate;
  const income = principal * discountRate * days / 365;
  const servicing = face * 0.01;
  const protocol = face * 0.005;
  const holdback = Math.max(0, face - principal - income - servicing - protocol);
  const waterfall = [
    ['Principal', principal, 'bg-primary'],
    ['Pool income', income, 'bg-emerald-400'],
    ['Servicing', servicing, 'bg-amber-400'],
    ['Protocol', protocol, 'bg-orange-400'],
    ['Back to seller', holdback, 'bg-muted'],
  ] as const;
  const money = (value: number) => `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

  function scrollTo(id: string) {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }

  function goTo(target: ActionTab) {
    setActionTab(target);
    requestAnimationFrame(() => scrollTo(`action-${target}`));
  }

  const sectionTitle = 'text-[15px] font-semibold tracking-tight';
  const sectionNote = 'mt-0.5 text-xs text-muted-foreground';

  return (
    <div className="space-y-10">
      {/* Hero: one idea, one pool summary, one next move. */}
      <section className="grid gap-8 pt-2 lg:grid-cols-[1.1fr_.9fr] lg:items-center">
        <div>
          <h1 className="max-w-[18ch] text-[clamp(2.2rem,4.4vw,3.4rem)] leading-[1.05] font-bold tracking-tight">
            Fund freight invoices. See where your money goes.
          </h1>
          <p className="mt-4 max-w-[52ch] text-sm text-muted-foreground">
            Freight companies wait 30 to 90 days to be paid. Your USDT funds their advance,
            and repayments flow back through the pool. You never paste a contract address or
            hand us a key.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="primary" onClick={() => goTo(nextTarget)}>Request a deposit</Button>
          </div>
        </div>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className={sectionTitle}>{poolLabel}</h2>
              <p className="text-[11px] text-muted-foreground">
                Testnet{cycleDays ? ` · ${cycleDays}-day cycle` : ''}
              </p>
            </div>
            <Badge variant={whitelisted === false ? 'secondary' : 'default'}>
              {whitelisted === null ? 'Checking wallet' : whitelisted ? 'Whitelisted' : 'Not whitelisted'}
            </Badge>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-5">
            <div>
              <div className="text-[11px] tracking-wider text-muted-foreground uppercase">Pool value</div>
              <div className="mt-1 text-[26px] leading-tight font-semibold tabular-nums">
                {latest ? compactUsd(latest.pool_value) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] tracking-wider text-muted-foreground uppercase">Senior price</div>
              <div className="mt-1 text-[26px] leading-tight font-semibold tabular-nums">
                {latest ? fromSmallestUnits(latest.senior_price, 4) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] tracking-wider text-muted-foreground uppercase">Riskier price</div>
              <div className="mt-1 text-[26px] leading-tight font-semibold tabular-nums">
                {latest ? fromSmallestUnits(latest.junior_price, 4) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] tracking-wider text-muted-foreground uppercase">Next epoch (est.)</div>
              <div className="mt-1 text-[26px] leading-tight font-semibold tabular-nums">
                {countdown(epochStatus?.estimatedNextAt)}
              </div>
            </div>
          </div>
          <p className="mt-4 text-[11px] text-muted-foreground">
            {targetYield !== null ? `Safe target ${targetYield}% · ` : ''}
            {juniorFloor !== null ? `Riskier floor ${juniorFloor}% · ` : ''}
            {fx ? `₦${fx.rate.toLocaleString()} per USDT` : 'FX rate unavailable'}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Ops closes epochs by hand; the date above is an estimate from the pool cycle.
          </p>
          <div className="mt-5 border-t pt-4">
            <PoolSelect pools={pools} value={pool} onChange={setPool} />
          </div>
        </Card>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3">
        <div>
          <div className="text-[11px] tracking-wider text-muted-foreground uppercase">Test USDT in your wallet</div>
          <div className="text-lg font-semibold tabular-nums">{fromSmallestUnits(mockBalance, 2)}</div>
        </div>
        {mockBalance < 100_000_000n && (
          <Button variant="outline" onClick={() => void getTestUsdt()}>Get test USDT</Button>
        )}
      </div>

      <NextStep
        sentence={!kycApproved
          ? kycStatus === 'Not checked'
            ? 'Verify your identity to start investing.'
            : 'Identity check received. Ops will approve your wallet next.'
          : hasShares
            ? `You hold ${positions.length} share type${positions.length === 1 ? '' : 's'}. Request cash-out at the next epoch close.`
            : 'Invest USDT to receive shares in this pool.'}
        reason={!kycApproved
          ? 'Identity checks and pool whitelisting are both required by the contract.'
          : 'Shares are issued when ops closes an epoch.'}
        action={!kycApproved
          ? <VerifyIdentityButton label={kycStatus === 'Not checked' ? 'Verify identity' : 'Check identity again'} />
          : <Button variant="ghost" onClick={() => goTo(nextTarget)}>
            {nextTarget === 'invest' ? 'Invest USDT →' : 'Request cash-out →'}
          </Button>}
      />
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') ? 'error' : message.includes('submitted') ? 'success' : 'info'}
        hash={resultHash}
      />

      <StatBand
        title="Your pool position"
        description="Shares settle at epoch close. Cash-out requests stay pending until then."
        stats={[
          { label: 'Pending requests', value: requests.length },
          {
            label: 'Safe shares',
            value: fromSmallestUnits(positions.find((p) => p.tranche === 'Senior')?.shares ?? 0, 2),
            hint: wallet.address ? undefined : 'Connect a wallet to see your shares.',
          },
          {
            label: 'Riskier shares',
            value: fromSmallestUnits(positions.find((p) => p.tranche === 'Junior')?.shares ?? 0, 2),
            hint: wallet.address ? undefined : 'Connect a wallet to see your shares.',
          },
          {
            label: 'Last epoch value',
            value: latest ? compactUsd(latest.pool_value) : '—',
            detail: latest ? `${fromSmallestUnits(latest.pool_value, 2)} USDT` : undefined,
            dividerBefore: true,
          },
        ]}
      />

      {stats && (
        <section className="border-t pt-10">
          <h2 className="text-[24px] font-bold tracking-tight">Track record, bad days included</h2>
          <p className="mt-1 max-w-[62ch] text-xs text-muted-foreground">
            Live from the testnet invoices this pool has handled.
          </p>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[11px] tracking-wider text-muted-foreground uppercase">
                      <th className="px-3 py-2 text-left font-medium">Status</th>
                      <th className="px-3 py-2 text-right font-medium">Invoices</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['Funded', stats.funded],
                      ['Repaid', stats.repaid],
                      ['Late, 30+ days', stats.late],
                      ['Defaulted', stats.defaulted],
                    ].map(([label, count]) => (
                      <tr key={label} className="border-t">
                        <td className="px-3 py-2">{label}</td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Total advanced: {fromSmallestUnits(stats.funded_amount, 0)} USDT
              </p>
            </Card>

            <Card>
              <h3 className={sectionTitle}>Where a repayment goes</h3>
              <p className={sectionNote}>
                Illustration from invoice {sampleInvoice?.invoice_number ?? 'a real invoice'} with the live pool settings.
              </p>
              {face > 0 ? (
                <>
                  <div className="mt-4 flex h-11 w-full overflow-hidden rounded-lg bg-muted">
                    {waterfall.map(([label, value, color]) => (
                      <div
                        key={label}
                        className={`${color} flex min-w-0 items-center justify-center text-[11px] font-semibold text-primary-foreground tabular-nums`}
                        style={{ flexGrow: Math.max(value, 0.01) }}
                        title={`${label}: ${money(value)}`}
                      >
                        {label === 'Principal' && value / face > 0.12 ? `${Math.round(value / face * 100)}%` : ''}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                    {waterfall.map(([label, value, color]) => (
                      <span key={label} className="inline-flex items-center gap-1.5">
                        <span className={`inline-block size-2.5 rounded-sm ${color}`} aria-hidden="true" />
                        {label} {money(value)}
                      </span>
                    ))}
                  </div>
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    {days}-day invoice · 85% advance · {(discountRate * 100).toFixed(0)}% discount
                  </p>
                </>
              ) : (
                <p className="mt-4 text-xs text-muted-foreground">No repaid invoice available yet.</p>
              )}
            </Card>
          </div>
        </section>
      )}

      {/* One surface: the action on the left, what you own on the right. */}
      <Card>
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[24px] font-bold tracking-tight">Move money</h2>
              <StatHint text="Your USDT goes into the pool now. Shares are issued at the next epoch close." />
            </div>
            <p className={sectionNote}>Both actions settle at the next epoch close.</p>
            <div className="mt-4">
              <Tabs value={actionTab} onValueChange={(v) => { if (v) setActionTab(v as ActionTab); }}>
                <TabsList>
                  <TabsTrigger value="invest">Invest USDT</TabsTrigger>
                  <TabsTrigger value="cash-out">Request cash-out</TabsTrigger>
                </TabsList>

                <TabsContent value="invest" className="mt-5">
                  <div id="action-invest">
                    <div className="space-y-8">
                      <div className="space-y-2">
                        <Label>Share type</Label>
                        <Select value={tranche} onValueChange={(v) => { if (v === 'Senior' || v === 'Junior') setTranche(v); }}>
                          <SelectTrigger aria-label="Share type for investing" className="w-full max-w-[420px]">
                            <SelectValue>{tranche === 'Senior' ? 'Safe share (Senior)' : 'Riskier share (Junior)'}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Senior">Safe share (Senior)</SelectItem>
                            <SelectItem value="Junior">Riskier share (Junior)</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="m-0 text-[11px] text-muted-foreground">
                          Safe shares have a steadier target return. Riskier shares take losses first but can earn more.
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="invest-amount">Amount (USDT)</Label>
                        <Input id="invest-amount" className="max-w-[420px]" value={investAmount} onChange={(e) => setInvestAmount(e.target.value)} placeholder="1000.50" />
                      </div>
                      <Button variant="primary" onClick={() => void run('request_deposit', [
                        { type: 'address', value: wallet.address ?? '' },
                        { type: 'enum', value: tranche },
                        { type: 'i128', value: toSmallestUnits(investAmount) ?? '0' },
                      ], 'invest', true)}>Invest USDT</Button>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="cash-out" className="mt-5">
                  <div id="action-cash-out">
                    <div className="space-y-8">
                      <p className="m-0 text-xs text-muted-foreground">
                        You can ask to take money out, but it only settles at the next epoch close.
                      </p>
                      <div className="space-y-2">
                        <Label>Share type</Label>
                        <Select value={tranche} onValueChange={(v) => { if (v === 'Senior' || v === 'Junior') setTranche(v); }}>
                          <SelectTrigger aria-label="Share type for cash-out" className="w-full max-w-[420px]">
                            <SelectValue>{tranche === 'Senior' ? 'Safe share (Senior)' : 'Riskier share (Junior)'}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Senior">Safe share (Senior)</SelectItem>
                            <SelectItem value="Junior">Riskier share (Junior)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="withdraw-shares">Number of shares</Label>
                        <Input id="withdraw-shares" className="max-w-[420px]" value={withdrawShares} onChange={(e) => setWithdrawShares(e.target.value)} placeholder="100" />
                        <p className="m-0 text-[11px] text-muted-foreground">Shares are tokens, not USDT. One share token has 7 decimals.</p>
                      </div>
                      <Button variant="primary" onClick={() => void run('request_withdraw', [
                        { type: 'address', value: wallet.address ?? '' },
                        { type: 'enum', value: tranche },
                        { type: 'i128', value: toSmallestUnits(withdrawShares) ?? '0' },
                      ], 'request cash-out', true)}>Request cash-out</Button>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>

          <div className="space-y-6 lg:border-l lg:pl-10">
            <section aria-labelledby="position-heading">
              <h3 id="position-heading" className="text-[24px] font-bold tracking-tight">Your position</h3>
              <p className={sectionNote}>Identity: {kycStatus}. Shares appear after the first epoch close.</p>
              <div className="mt-3">
                <DataTable
                  headers={['Share type', 'Shares']}
                  numericColumns={[1]}
                  rows={positions.map((p) => [p.tranche === 'Senior' ? 'Safe (Senior)' : 'Riskier (Junior)', <Amount key={p.tranche} value={p.shares} emphasis="large" />])}
                  empty={<EmptyState title="No shares yet" hint="Invest USDT and wait for the next epoch close." />}
                />
              </div>
            </section>

            <section aria-labelledby="tokens-heading" className="border-t pt-5">
              <h3 id="tokens-heading" className={sectionTitle}>Your share tokens</h3>
              <p className={sectionNote}>Receipt tokens in this pool. They are issued when an epoch closes.</p>
              <div className="mt-3">
                <DataTable
                  headers={['Token', 'Your balance', 'Receipt contract']}
                  numericColumns={[1]}
                  rows={vaults.map((vault) => {
                    const shares = positions.find((p) => p.tranche === vault.tranche)?.shares ?? '0';
                    const symbol = vault.symbol || (vault.tranche === 'Senior' ? 'SAFE' : 'RISK');
                    return [
                      <span key={`symbol-${vault.address}`}>
                        <strong>{symbol}</strong>
                        <span className="ml-2 text-[11px] text-muted-foreground">
                          {vault.tranche === 'Senior' ? 'Safe share' : 'Riskier share'}
                        </span>
                      </span>,
                      <span key={`balance-${vault.address}`} className="tabular-nums">{fromSmallestUnits(shares, 2)}</span>,
                      <a
                        key={`address-${vault.address}`}
                        href={`https://stellar.expert/explorer/testnet/contract/${vault.address}`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                        title={vault.address}
                      >
                        {vault.address.slice(0, 8)}…{vault.address.slice(-4)}
                      </a>,
                    ];
                  })}
                  empty={<EmptyState title="No share tokens yet" hint="Tokens appear after your first deposit settles." />}
                />
              </div>
            </section>
          </div>
        </div>
      </Card>

      {/* Activity sits outside a shared card: two distinct ledgers, two cards. */}
      <section className="border-t pt-10">
        <h2 className="text-[24px] font-bold tracking-tight">Activity and history</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Requests settle at the next epoch close; epochs record the result.
        </p>
        <div className="mt-5 space-y-5">
          <Card>
            <h3 className={sectionTitle}>Pending requests</h3>
            <div className="mt-3">
              <DataTable
                headers={['ID', 'Type', 'Share type', 'Amount', 'Status', 'Action']}
                numericColumns={[0, 3]}
                minWidth={520}
                rows={requests.map((r) => [
                  <span key={`id-${r.id}`} style={{ fontVariantNumeric: 'tabular-nums' }}>{r.id}</span>,
                  r.kind === 'deposit' ? 'Invest' : 'Cash-out',
                  r.tranche === 'Senior' ? 'Safe' : 'Riskier',
                  <Amount key={`amt-${r.id}`} value={r.amount} />,
                  r.status,
                  <Button variant="ghost" key={`cancel-${r.id}`} onClick={() => void run('cancel_request', [{ type: 'u64', value: r.id }], 'cancel request', true)}>Cancel request</Button>,
                ])}
                empty={<EmptyState title="No pending requests" hint="Investments and cash-outs appear here until the next epoch close." />}
              />
            </div>
          </Card>

          <Card>
            <h3 className={sectionTitle}>Epoch history</h3>
            <p className={sectionNote}>Share prices and pool value at each epoch close.</p>
            <p className="ui-narrow-only mt-2 text-[11px] text-muted-foreground">Swipe to see all columns.</p>
            <div className="mt-3">
              <DataTable
                headers={['Epoch', 'Pool value', 'Safe value', 'Riskier value', 'Safe price', 'Riskier price']}
                numericColumns={[0, 1, 2, 3, 4, 5]}
                narrowCards={false}
                minWidth={560}
                rows={epochs.map((e) => [
                  e.epoch,
                  <Amount key={`pv-${e.epoch}`} value={e.pool_value} />,
                  <Amount key={`sv-${e.epoch}`} value={e.senior_value} />,
                  <Amount key={`jv-${e.epoch}`} value={e.junior_value} />,
                  <Amount key={`sp-${e.epoch}`} value={e.senior_price} digits={7} />,
                  <Amount key={`jp-${e.epoch}`} value={e.junior_price} digits={7} />,
                ])}
                empty={<EmptyState title="No epochs yet" hint="An epoch appears after ops closes the first one." />}
              />
            </div>
          </Card>
        </div>
      </section>

      <footer className="border-t pt-6 text-xs text-muted-foreground">
        Testnet only. Mock USDT, no real funds. Deposits settle at epoch close. External audit: not yet done.
      </footer>
    </div>
  );
}
