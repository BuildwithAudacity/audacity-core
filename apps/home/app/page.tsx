'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Truck } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL ?? '/api';

type Config = {
  assetLabels?: Record<string, string>;
  pools?: string[];
  defaultPool?: string;
  originator?: string;
  poolAsset?: string;
};
type Pool = { address: string; asset: string; config_json?: { id?: string } };
type Invoice = {
  id: string;
  seller_ref?: string;
  invoice_number?: string;
  shipper_id?: string;
  face_value_local?: string;
  due_date?: string | number;
  status?: string;
};
type PoolConfig = {
  senior_target_rate_bps?: string;
  cycle_days?: number;
  min_junior_ratio_bps?: string;
};
type Stats = { funded?: string; repaid?: string; late?: string; defaulted?: string };

type HomeData = {
  config: Config;
  pool: Pool | null;
  poolConfig: PoolConfig;
  stats: Stats;
  invoice: Invoice | null;
};

const empty: HomeData = {
  config: {}, pool: null, poolConfig: {}, stats: {}, invoice: null,
};

function money(value: number, digits = 0): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: digits, minimumFractionDigits: digits,
  }).format(value);
}

function dueDate(value: string | number | undefined): string {
  if (!value) return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return new Date(n < 1e12 ? n * 1000 : n).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function Section({ eyebrow, title, children }: {
  eyebrow?: string; title: string; children: React.ReactNode;
}) {
  return (
    <section className="mx-auto max-w-6xl px-6 py-20">
      {eyebrow && <div className="mb-3 text-[11px] font-semibold tracking-[0.18em] text-blue-700 uppercase">{eyebrow}</div>}
      <h2 className="max-w-3xl text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Hero({ data }: { data: HomeData }) {
  const invoice = data.invoice;
  const faceValue = Number(invoice?.face_value_local ?? 0);
  return (
    <header className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 text-white">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="text-lg font-semibold tracking-tight">Audacity</span>
        <div className="hidden items-center gap-7 text-sm text-white/70 md:flex">
          <a href="#how-it-works" className="hover:text-white">How it works</a>
          <a href="#pools" className="hover:text-white">Pools</a>
          <a href="#calculator" className="hover:text-white">Estimate returns</a>
        </div>
        <a href="/investor" className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-white/90">
          Launch app
        </a>
      </nav>

      <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-20 pt-10 lg:grid-cols-[1.05fr_.95fr]">
        <div>
          <h1 className="text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Earn from the goods<br />moving across <span className="text-sky-300">Africa.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">
            Audacity pools USDT into freight invoices that shippers have confirmed. Every advance,
            repayment and loss is recorded on Stellar.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/public" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-slate-900 hover:bg-white/90">
              Explore pools <ArrowRight className="h-4 w-4" />
            </a>
            <a href="#calculator" className="rounded-full border border-white/30 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10">
              Estimate returns
            </a>
          </div>
          <p className="mt-8 max-w-xl text-xs leading-relaxed text-white/50">
            Testnet demo with mock USDT. Trip details are illustrative; the invoice behind them is real.
            Pools and track record are live from the API.
          </p>
        </div>

        <div className="relative min-h-[360px] rounded-3xl border border-white/10 bg-white/5 p-8 backdrop-blur-sm">
          <svg viewBox="0 0 420 220" className="absolute inset-0 h-full w-full opacity-70" aria-hidden="true">
            <path d="M40 170 C 130 110, 210 120, 250 70 S 340 40, 380 55" fill="none" stroke="#7dd3fc" strokeWidth="2" strokeDasharray="6 6" />
            <circle cx="40" cy="170" r="5" fill="#7dd3fc" />
            <circle cx="250" cy="70" r="5" fill="#7dd3fc" />
            <circle cx="380" cy="55" r="5" fill="#7dd3fc" />
            <text x="22" y="195" fill="#cbd5e1" fontSize="12">Lagos</text>
            <text x="232" y="95" fill="#cbd5e1" fontSize="12">Ilorin</text>
            <text x="360" y="36" fill="#cbd5e1" fontSize="12">Kano</text>
          </svg>
          <Truck className="absolute bottom-24 left-10 h-16 w-16 text-white/80" strokeWidth={1} />
          <div className="absolute bottom-6 right-6 w-[260px] rounded-xl bg-slate-950/80 p-4 text-sm shadow-xl ring-1 ring-white/10">
            <div className="text-[10px] font-semibold tracking-wider text-sky-300 uppercase">Illustrative trip · testnet invoice</div>
            <div className="mt-2 font-medium">{invoice?.seller_ref ?? 'Trucki'} · {invoice?.invoice_number ?? '—'}</div>
            <div className="mt-1 text-white/60">Shipper {invoice?.shipper_id ?? '—'}</div>
            <div className="mt-3 flex justify-between text-xs text-white/60">
              <span>Face value {money(faceValue)} naira</span>
              <span>{invoice?.status ?? '—'}</span>
            </div>
            <div className="mt-1 text-xs text-white/60">Due {dueDate(invoice?.due_date)}</div>
          </div>
        </div>
      </div>
    </header>
  );
}

export default function HomePage() {
  const [data, setData] = useState<HomeData>(empty);
  const [amount, setAmount] = useState('10000');
  const [scenario, setScenario] = useState<'Expected' | 'Conservative' | 'Downside'>('Expected');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [configRes, poolsRes, invoicesRes] = await Promise.all([
          fetch(`${API}/config`, { cache: 'no-store' }),
          fetch(`${API}/pools`, { cache: 'no-store' }),
          fetch(`${API}/invoices?limit=1`, { cache: 'no-store' }),
        ]);
        if (!configRes.ok || !poolsRes.ok || !invoicesRes.ok) throw new Error('API unavailable');
        const config = await configRes.json() as Config;
        const pools = await poolsRes.json() as Pool[];
        const invoices = await invoicesRes.json() as Invoice[];
        const active = new Set(config.pools ?? []);
        const pool = pools.find((p) => p.address === config.defaultPool)
          ?? pools.find((p) => active.has(p.address))
          ?? pools.find((p) => p.config_json?.id === 'freight-pool-i')
          ?? pools[0] ?? null;
        let poolConfig: PoolConfig = {};
        let stats: Stats = {};
        if (pool) {
          const [pcRes, statsRes] = await Promise.all([
            fetch(`${API}/pool-config?pool=${encodeURIComponent(pool.address)}`, { cache: 'no-store' }),
            fetch(`${API}/stats/${encodeURIComponent(config.originator ?? '')}`, { cache: 'no-store' }),
          ]);
          if (pcRes.ok) poolConfig = await pcRes.json() as PoolConfig;
          if (statsRes.ok) stats = await statsRes.json() as Stats;
        }
        if (!cancelled) setData({ config, pool, poolConfig, stats, invoice: invoices[0] ?? null });
      } catch {
        // Keep the illustrative layout if the API is unavailable.
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const calc = useMemo(() => {
    const principal = Number(amount) || 0;
    const annual = Number(data.poolConfig.senior_target_rate_bps ?? 1000) / 10000;
    const cycleDays = Number(data.poolConfig.cycle_days ?? 30);
    const perCycle = principal * annual * (cycleDays / 365);
    const factor = scenario === 'Expected' ? 1 : scenario === 'Conservative' ? 0.6 : -0.5;
    const annualAdded = principal * annual * factor;
    return { perCycle: scenario === 'Downside' ? 0 : perCycle, year: principal + annualAdded };
  }, [amount, data.poolConfig, scenario]);

  const rate = Number(data.poolConfig.senior_target_rate_bps ?? 1000) / 100;
  const cycleDays = Number(data.poolConfig.cycle_days ?? 30);
  const cushion = Number(data.poolConfig.min_junior_ratio_bps ?? 1500) / 100;
  const poolName = data.pool?.config_json?.id ?? 'freight-pool-i';
  const assetLabel = data.pool ? data.config.assetLabels?.[data.pool.asset] ?? 'Mock USDT' : 'Mock USDT';

  return (
    <main className="min-h-screen bg-white">
      <Hero data={data} />

      <Section eyebrow="The problem" title="Africa’s freight runs on capital it can’t get.">
        <div className="grid gap-8 border-t pt-8 text-lg leading-relaxed text-slate-600 md:grid-cols-2">
          <p>Haulage operators have the contracts and the demand, but not the cash. Investors have the
            cash, but no way into the assets. The two rarely meet.</p>
          <p className="font-medium text-slate-900">Audacity connects the two.</p>
        </div>
      </Section>

      <Section title="Freight invoices, in one ring-fenced pool.">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {[
            ['Freight pools', 'Fund invoices for deliveries already made. Shippers confirm the invoice before the pool pays, and repay within the 30-day cycle. Pool asset: USDT.'],
            ['One originator per pool', 'Each pool belongs to one originator. A bad invoice in one pool cannot use capital from another.'],
            ['Two layers of risk', 'Senior shares grow toward a target rate. Junior capital takes losses first, up to the pool’s cushion. Both are pool settings, not promises.'],
            ['Recorded onchain', 'Every deposit, advance, repayment and loss is on Stellar. Anyone can check the track record without logging in.'],
          ].map(([title, body]) => (
            <div key={title} className="rounded-2xl border border-slate-200 p-6">
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section eyebrow="How it works" title="From highway to payout.">
        <div className="grid gap-6 md:grid-cols-4">
          {[
            ['1 · The invoice is registered', 'A trucker delivers the goods. The shipper confirms the invoice, and ops records it onchain.'],
            ['2 · The shipper confirms', 'Ops checks the documents and the shipper’s confirmation before the pool advances cash.'],
            ['3 · The shipper pays', 'The shipper pays the collection account. Ops converts the repayment to USDT and posts it onchain.'],
            ['4 · Your position updates', 'Share values change at each cycle close. You can request a withdrawal then, if there is free cash.'],
          ].map(([title, body]) => (
            <div key={title} className="border-t-2 border-blue-600 pt-5">
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section eyebrow="Live pool" title="The freight pool, live on testnet.">
        <p className="mb-8 max-w-2xl text-slate-600">One pool, funded with mock USDT on Stellar testnet. Its numbers below are read from the API, not typed into this page.</p>
        <div className="grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
          <div className="rounded-2xl border border-slate-200 p-8 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-semibold text-slate-900">{poolName}</h3>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">Testnet · mock USDT</span>
            </div>
            <p className="mt-3 text-sm text-slate-600">Invoices for completed deliveries, confirmed by the shipper and repaid in the {cycleDays}-day cycle.</p>
            <div className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-4">
              {[
                ['Pool asset', assetLabel],
                ['Senior target', `${money(rate, 1)}% a year`],
                ['Cycle', `${cycleDays} days`],
                ['Junior cushion', `${money(cushion, 0)}%`],
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="text-xs tracking-wide text-slate-500 uppercase">{label}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{value}</div>
                </div>
              ))}
            </div>
            <div className="mt-8 border-t pt-6 text-sm text-slate-600">
              Track record: {data.stats.funded ?? '—'} funded · {data.stats.repaid ?? '—'} repaid ·{' '}
              {data.stats.late ?? '—'} late · {data.stats.defaulted ?? '—'} defaulted
            </div>
            <a href="/investor" className="mt-6 inline-flex items-center gap-2 rounded-full bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800">
              Invest in this pool <ArrowRight className="h-4 w-4" />
            </a>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-8">
            <div className="opacity-30">
              <h3 className="text-xl font-semibold text-slate-900">Truck pools</h3>
              <p className="mt-3 text-sm text-slate-600">Own a share of working trucks. Planned for a separate system.</p>
              <div className="mt-8 space-y-3 text-sm text-slate-600">
                <div>Trucki · Truck Pool #1</div>
                <div>Ogun Movers · Truck Pool #1</div>
              </div>
            </div>
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/25 backdrop-blur-[2px]">
              <div className="rounded-xl bg-slate-950/80 px-6 py-4 text-center text-white shadow-xl">
                <div className="text-xl font-extrabold tracking-widest">COMING SOON</div>
                <div className="mt-1 text-xs text-white/70">Truck pools are planned. Nothing to invest in yet.</div>
              </div>
            </div>
          </div>
        </div>
        <p className="mt-6 text-xs text-slate-500">Testnet figures. Mock USDT. Target rates are settings, not guaranteed returns.</p>
      </Section>

      <Section eyebrow="Calculator" title="See what your money moves.">
        <div id="calculator" className="grid gap-8 rounded-2xl border border-slate-200 p-8 lg:grid-cols-[1fr_1fr]">
          <div>
            <p className="text-slate-600">Pick the pool and an amount. See how the senior target accrues over a {cycleDays}-day cycle, and where the risk sits.</p>
            <label className="mt-8 block text-sm font-medium text-slate-700" htmlFor="amount">You invest (USDT)</label>
            <input
              id="amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 text-lg tabular-nums"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {['1000', '10000', '25000'].map((preset) => (
                <button key={preset} onClick={() => setAmount(preset)} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  {money(Number(preset))}
                </button>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap gap-2">
              {(['Expected', 'Conservative', 'Downside'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setScenario(s)}
                  className={`rounded-full px-4 py-2 text-sm font-medium ${scenario === s ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-6">
            <div className="text-xs tracking-wide text-slate-500 uppercase">Estimated value after 12 months</div>
            <div className="mt-1 text-4xl font-semibold tabular-nums text-slate-900">{money(calc.year, 2)} USDT</div>
            <div className="mt-6 border-t pt-5 text-sm text-slate-600">
              Estimated value added each {cycleDays}-day cycle: <strong className="tabular-nums text-slate-900">{money(calc.perCycle, 2)} USDT</strong>
            </div>
            <div className="mt-4 text-sm text-slate-600">Junior capital takes losses first, up to {money(cushion, 0)}% of the pool.</div>
            <div className="mt-4 text-sm text-slate-600">Cycle closes are set by ops, not a fixed calendar date. Withdrawals settle from free cash at close; shortfalls roll over.</div>
            <div className="mt-6 flex items-start gap-2 text-xs text-slate-500">
              <Check className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Expected uses the pool’s live {money(rate, 1)}% annual senior target, accrued per {cycleDays}-day cycle. Targets are not guarantees. Sample figures for design review.</span>
            </div>
          </div>
        </div>
      </Section>

      <footer className="border-t bg-slate-50 px-6 py-12 text-sm leading-relaxed text-slate-600">
        <div className="mx-auto max-w-6xl">
          Testnet with demo keys and mock USDT. No real funds. The track record comes from a recorded testnet dry run.
          The FX rate is a suggestion ops confirms. External audit and production keys are still outstanding.
          Truck pools are planned, not available.
          <div className="mt-4 flex gap-6">
            <a href="/public" className="text-blue-700 hover:underline">Public track record</a>
            <a href="/investor" className="text-blue-700 hover:underline">Investor app</a>
          </div>
        </div>
      </footer>
    </main>
  );
}
