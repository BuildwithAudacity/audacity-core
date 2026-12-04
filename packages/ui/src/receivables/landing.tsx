'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AUDACITY_MARK_LIGHT,
} from './logos.ts';
import {
  IconArrowRight,
  IconChartBar,
  IconExternal,
  IconPlus,
  IconPools,
  IconSealCheck,
  IconShieldCheck,
  IconTrack,
  IconUsers,
} from './icons.tsx';
import {
  apiJson,
  fmtCompact,
  fmtMoney,
  fromUnits,
  humanCustomerLabel,
  invoiceStatusMeta,
  isFundedStatus,
  toNum,
  type ApiConfig,
  type ApiEpoch,
  type ApiInvoice,
  type ApiPoolConfig,
  type ApiStats,
} from './api.ts';

interface LandingData {
  stats: ApiStats | null;
  invoices: ApiInvoice[];
  poolValue: number;
  poolConfig: ApiPoolConfig | null;
}

const FAQ_ITEMS = [
  {
    q: 'What is an invoice pool?',
    a: 'A shared pot of USDT that pays haulage companies early for deliveries they have already made. When their customers pay, the money flows back into the pool with a fee on top.',
  },
  {
    q: 'What is the difference between the safe and riskier share?',
    a: 'Both earn from the same invoices. The safe share is paid back first and is steadier. The riskier share takes losses first if a customer doesn’t pay, so it can earn more but can also lose more.',
  },
  {
    q: 'How do I put money in or take it out?',
    a: 'You send a request in the investor app. Requests are handled together when the pool closes its current round, so money moves on a set day, not instantly.',
  },
  {
    q: 'What happens if a customer pays late or doesn’t pay?',
    a: 'Our team follows up on late invoices. If an invoice can’t be recovered, the riskier share absorbs the loss before the safe share does.',
  },
  {
    q: 'Where do you operate?',
    a: 'We started with haulage companies in West Africa and are growing across emerging markets where businesses wait longest to get paid.',
  },
  {
    q: 'What is an originator?',
    a: 'A partner that brings invoices to Audacity on behalf of the haulage companies it works with, such as a logistics platform or fleet partner. It checks and collects the invoices, and earns a servicing fee for doing so.',
  },
  {
    q: 'Who can use Audacity Receivables?',
    a: 'Investors who pass our identity checks, and originator partners that we have approved.',
  },
];

export function ReceivablesLanding() {
  const [loaded, setLoaded] = useState(false);
  const [data, setData] = useState<LandingData>({
    stats: null,
    invoices: [],
    poolValue: 0,
    poolConfig: null,
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const cfg = await apiJson<ApiConfig>('/config');
        const defaultPool = cfg.defaultPool || cfg.pools?.[0] || '';
        const [stats, invoices, epochs, poolConfig] = await Promise.all([
          cfg.originator
            ? apiJson<ApiStats>(`/stats/${encodeURIComponent(cfg.originator)}`).catch(() => null)
            : Promise.resolve(null),
          apiJson<ApiInvoice[]>('/invoices?limit=200').catch(() => []),
          defaultPool
            ? apiJson<ApiEpoch[]>(`/epochs?pool=${encodeURIComponent(defaultPool)}`).catch(() => [])
            : Promise.resolve([]),
          defaultPool
            ? apiJson<ApiPoolConfig>(`/pool-config?pool=${encodeURIComponent(defaultPool)}`).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        const latest = epochs[0];
        setData({
          stats,
          invoices,
          poolValue: latest ? fromUnits(latest.pool_value) : 0,
          poolConfig,
        });
      } catch {
        // Keep initial empty state cleanly
      } finally {
        if (!cancelled) setLoaded(true);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const paidOutTotal = useMemo(() => {
    const fromStats = fromUnits(data.stats?.funded_amount);
    if (fromStats > 0) return fromStats;
    return data.invoices.reduce((s, i) => s + fromUnits(i.advance), 0);
  }, [data.stats, data.invoices]);

  const fundedCount = data.stats?.funded !== undefined
    ? toNum(data.stats.funded, 0)
    : data.invoices.filter((i) => isFundedStatus(i.status)).length;
  const repaidCount = toNum(data.stats?.repaid, 0) || data.invoices.filter((i) => i.status === 'Repaid').length;
  const lateCount = toNum(data.stats?.late, 0) || data.invoices.filter((i) => i.status === 'Late').length;
  const defaultedCount = toNum(data.stats?.defaulted, 0) || data.invoices.filter((i) => i.status === 'Defaulted').length;
  const paidBackTotal = data.invoices.reduce((s, i) => s + fromUnits(i.repaid), 0);

  // Live worked example based on pool config (120,000 USDT, 30 days)
  const exampleFace = 120_000;
  const advRate = toNum(data.poolConfig?.advance_rate_bps, 8500) / 10_000;
  const discRate = toNum(data.poolConfig?.discount_rate_bps, 1200) / 10_000;
  const servRate = toNum(data.poolConfig?.servicing_fee_bps, 100) / 10_000;
  const protRate = toNum(data.poolConfig?.protocol_fee_bps, 50) / 10_000;
  const exAdv = exampleFace * advRate;
  const exInc = (exAdv * discRate * 30) / 365;
  const exServ = exampleFace * servRate;
  const exProt = exampleFace * protRate;
  const exHold = Math.max(0, exampleFace - exAdv - exInc - exServ - exProt);

  const sampleInvoices = useMemo(() => {
    const sorted = [...data.invoices].sort((a, b) => toNum(b.id, 0) - toNum(a.id, 0));
    const picks: ApiInvoice[] = [];
    const seen = new Set<string>();
    // Showcase a representative mix of statuses like the artboard (Funded, Verified/Registered, Late, Repaid)
    for (const status of ['Funded', 'Registered', 'Verified', 'Late', 'Repaid']) {
      const match = sorted.find((i) => i.status === status && !seen.has(String(i.id)));
      if (match && picks.length < 4) {
        picks.push(match);
        seen.add(String(match.id));
      }
    }
    for (const inv of sorted) {
      if (picks.length >= 4) break;
      if (!seen.has(String(inv.id))) {
        picks.push(inv);
        seen.add(String(inv.id));
      }
    }
    return picks;
  }, [data.invoices]);

  const protections = [
    {
      icon: <IconSealCheck size="s24" />,
      title: 'Checked before funding',
      desc: 'Every invoice is reviewed by our team before it can receive money.',
    },
    {
      icon: <IconChartBar size="s24" />,
      title: 'Limits per customer',
      desc: 'No single customer can make up too much of a pool.',
    },
    {
      icon: <IconPools size="s24" />,
      title: 'Two levels of risk',
      desc: 'The safe share is paid before the riskier share, so you choose how much risk you take.',
    },
    {
      icon: <IconUsers size="s24" />,
      title: 'Two signatures for big actions',
      desc: 'Changes to a pool need two of three keys, so no one person can act alone.',
    },
    {
      icon: <IconShieldCheck size="s24" />,
      title: 'Checked wallets only',
      desc: 'Only wallets that have passed identity checks can invest.',
    },
    {
      icon: <IconTrack size="s24" />,
      title: 'Public track record',
      desc: 'Every advance and repayment is recorded on the blockchain and shown in public.',
    },
  ];

  const comparisonRows: Array<[string, string, string, string]> = [
    ['Grow without tying up your own money', 'Yes', 'No', 'Partly'],
    ['Carriers paid in days', 'Yes', 'Yes', 'After weeks of setup'],
    ['Pay only for invoices you fund', 'Yes', 'Not applicable', 'No'],
    ['Earn a fee for checking and collecting', 'Yes', 'No', 'No'],
    ['Public track record that builds trust', 'Yes', 'No', 'No'],
  ];

  return (
    <div className="au" style={{ background: 'var(--surface-0)' }}>
      {/* Dark Hero */}
      <header style={{ background: '#0C0D0F', color: '#FFFFFF' }}>
        <nav
          aria-label="Receivables"
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '14px clamp(16px, 4vw, 32px)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px 28px',
            minHeight: 72,
            flexWrap: 'wrap',
          }}
        >
          <a
            href="https://audacitydao.com"
            style={{
              display: 'inline-flex',
              gap: 10,
              alignItems: 'center',
              color: '#FFFFFF',
              textDecoration: 'none',
              fontWeight: 600,
            }}
          >
            <img src={AUDACITY_MARK_LIGHT} alt="" style={{ height: 22 }} />
            Audacity
          </a>
          <div style={{ display: 'flex', gap: 28, fontSize: 14, flexWrap: 'wrap' }}>
            <a href="#investors" style={{ color: '#D5DBE7', textDecoration: 'none' }}>For investors</a>
            <a href="#originators" style={{ color: '#D5DBE7', textDecoration: 'none' }}>For originators</a>
            <a href="#track-record" style={{ color: '#D5DBE7', textDecoration: 'none' }}>Track record</a>
            <a href="#faq" style={{ color: '#D5DBE7', textDecoration: 'none' }}>FAQ</a>
          </div>
          <span style={{ flex: 1 }} />
          <a
            href="/originator"
            className="au-btn sm"
            style={{ background: 'transparent', color: '#FFFFFF', borderColor: 'rgba(255,255,255,.3)' }}
          >
            Originator app
          </a>
          <a
            href="/investor"
            className="au-btn sm"
            style={{ background: '#FFFFFF', color: '#0C0D0F' }}
          >
            Investor app
          </a>
        </nav>

        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: 'clamp(48px, 8vw, 96px) clamp(16px, 4vw, 32px)',
            display: 'grid',
            gap: 40,
          }}
        >
          <span
            style={{
              font: '500 13px/16px var(--font-sans)',
              color: '#B9C3D6',
              display: 'inline-flex',
              gap: 8,
              alignItems: 'center',
            }}
          >
            <span style={{ width: 6, height: 6, background: '#0C52FF' }} />
            Audacity Receivables · invoice pools, live on testnet
          </span>
          <h1
            style={{
              margin: 0,
              fontSize: 'clamp(40px, 6vw, 76px)',
              lineHeight: 1.04,
              letterSpacing: '-0.03em',
              fontWeight: 300,
              maxWidth: 900,
            }}
          >
            Get paid for today’s deliveries. Earn as they’re paid back.
          </h1>
          <p style={{ margin: 0, fontSize: 18, lineHeight: '28px', color: '#C9D1E0', maxWidth: 620 }}>
            In fast-growing markets, haulage companies wait 30 to 90 days for customers to pay. Audacity Receivables pays them early with investors’ USDT, and investors earn as every invoice is paid back.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a href="#investors" className="au-btn" style={{ background: '#FFFFFF', color: '#0C0D0F' }}>
              Start investing{' '}
              <span className="ic" style={{ background: '#0C0D0F', color: '#FFFFFF' }}>
                <IconArrowRight />
              </span>
            </a>
            <a
              href="#originators"
              className="au-btn"
              style={{ background: 'transparent', color: '#FFFFFF', borderColor: 'rgba(255,255,255,.3)', padding: '0 20px' }}
            >
              Become a partner
            </a>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 24,
              borderTop: '1px solid rgba(255,255,255,.14)',
              paddingTop: 32,
              marginTop: 24,
            }}
          >
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 13, color: '#B9C3D6' }}>Paid out to haulage companies</span>
              <span className="num" style={{ fontSize: 36, fontWeight: 300, letterSpacing: '-0.02em' }}>
                {loaded ? `$${fmtCompact(paidOutTotal)}` : <span className="au-skel lg" style={{ opacity: 0.2 }} />}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 13, color: '#B9C3D6' }}>Invoices funded</span>
              <span className="num" style={{ fontSize: 36, fontWeight: 300, letterSpacing: '-0.02em' }}>
                {loaded ? fundedCount : <span className="au-skel lg" style={{ minWidth: 64, opacity: 0.2 }} />}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 13, color: '#B9C3D6' }}>Paid back so far</span>
              <span className="num" style={{ fontSize: 36, fontWeight: 300, letterSpacing: '-0.02em' }}>
                {loaded ? `$${fmtCompact(paidBackTotal)}` : <span className="au-skel lg" style={{ opacity: 0.2 }} />}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 13, color: '#B9C3D6' }}>Pool value</span>
              <span className="num" style={{ fontSize: 36, fontWeight: 300, letterSpacing: '-0.02em' }}>
                {loaded ? `$${fmtCompact(data.poolValue)}` : <span className="au-skel lg" style={{ opacity: 0.2 }} />}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* How it works */}
      <section style={{ background: 'var(--surface-50)', padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'grid', gap: 40 }}>
          <div style={{ display: 'grid', gap: 12, maxWidth: 640 }}>
            <span className="au-label">How it works</span>
            <h2 style={{ margin: 0, fontSize: 44, lineHeight: '50px', fontWeight: 300, letterSpacing: '-0.02em' }}>
              From delivery to repayment in four steps.
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            {[
              ['1', 'A partner registers the invoice', 'One of our originator partners adds an invoice from a haulage company it works with, with proof of delivery.'],
              ['2', 'Our team checks it', 'We check the documents before a single dollar moves. Only checked invoices can be funded.'],
              ['3', 'The haulage company gets paid early', 'Up to 85% of the invoice is paid out in USDT straight away, instead of waiting 30 to 90 days.'],
              ['4', 'The customer pays, investors first', 'When the customer pays, the pool is paid back first, then fees, then the rest goes back to the haulage company.'],
            ].map(([n, title, desc]) => (
              <div
                key={n}
                style={{
                  display: 'grid',
                  gap: 10,
                  alignContent: 'start',
                  padding: 24,
                  background: 'var(--surface-0)',
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    display: 'grid',
                    placeItems: 'center',
                    background: 'var(--ink)',
                    color: 'var(--on-brand)',
                    font: '500 12px/1 var(--font-data)',
                  }}
                >
                  {n}
                </span>
                <span style={{ fontWeight: 600, fontSize: 16 }}>{title}</span>
                <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink-2)' }}>{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* For investors */}
      <section id="investors" style={{ padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'flex', flexWrap: 'wrap', gap: 64, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 420px', display: 'grid', gap: 24 }}>
            <span className="au-label brand">For investors</span>
            <h2 style={{ margin: 0, fontSize: 44, lineHeight: '50px', fontWeight: 300, letterSpacing: '-0.02em' }}>
              Earn from real invoices, at the risk level you choose.
            </h2>
            <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: 16, lineHeight: '24px' }}>
              Put in USDT and get shares in the pool. Your shares grow in value as invoices are paid back. Deposits and cash-outs are handled together at the end of each round.
            </p>
            <a href="/investor/start" className="au-btn primary" style={{ justifySelf: 'start' }}>
              Open the investor app{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </a>
          </div>

          <div style={{ flex: '1 1 460px', display: 'grid', gap: 16 }}>
            <div className="au-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 20, fontWeight: 500 }}>Safe share</span>
                <span className="au-chip positive">Paid first</span>
              </div>
              <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: 14, lineHeight: '20px' }}>
                Paid back before anyone else. Steadier growth, for investors who put safety first.
              </p>
            </div>
            <div className="au-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 20, fontWeight: 500 }}>Riskier share</span>
                <span className="au-chip warning">Takes losses first</span>
              </div>
              <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: 14, lineHeight: '20px' }}>
                Earns more when invoices are paid, but absorbs losses first if a customer doesn’t pay.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Where the money goes */}
      <section style={{ background: 'var(--surface-50)', padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'grid', gap: 32 }}>
          <div style={{ display: 'grid', gap: 12, maxWidth: 680 }}>
            <span className="au-label">Where the money goes</span>
            <h2 style={{ margin: 0, fontSize: 36, lineHeight: '42px', fontWeight: 300, letterSpacing: '-0.02em' }}>
              One 120,000 USDT invoice, paid back in 30 days.
            </h2>
            <p style={{ margin: 0, color: 'var(--ink-2)' }}>
              The haulage company got {fmtMoney(exAdv, 0)} USDT upfront ({Math.round(advRate * 100)}%). When its customer paid, every dollar went here:
            </p>
          </div>
          <div
            style={{ display: 'flex', height: 48, gap: 2 }}
            role="img"
            aria-label={`Of 120,000 USDT: ${fmtMoney(exAdv, 0)} back to the pool, ${fmtMoney(exInc, 0)} pool income, ${fmtMoney(exServ, 0)} servicing, ${fmtMoney(exProt, 0)} platform fee, ${fmtMoney(exHold, 0)} back to the company`}
          >
            <div style={{ flex: exAdv, background: 'var(--brand)' }} />
            <div style={{ flex: exInc, minWidth: 6, background: 'var(--navy)' }} />
            <div style={{ flex: exServ, minWidth: 6, background: 'var(--brand-mid)' }} />
            <div style={{ flex: exProt, minWidth: 6, background: 'var(--ink-3)' }} />
            <div style={{ flex: exHold, background: 'var(--freight)' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 24 }}>
            <div className="au-stat">
              <span className="au-label brand">Back to the pool</span>
              <div className="v md">{fmtMoney(exAdv)}</div>
              <span className="sub">The advance, returned first</span>
            </div>
            <div className="au-stat">
              <span className="au-label">Earned by investors</span>
              <div className="v md">{fmtMoney(exInc)}</div>
              <span className="sub">The pool’s income</span>
            </div>
            <div className="au-stat">
              <span className="au-label">Servicing</span>
              <div className="v md">{fmtMoney(exServ)}</div>
              <span className="sub">To the partner, for checking and collecting</span>
            </div>
            <div className="au-stat">
              <span className="au-label">Platform fee</span>
              <div className="v md">{fmtMoney(exProt)}</div>
              <span className="sub">Audacity</span>
            </div>
            <div className="au-stat">
              <span className="au-label freight">Back to the haulage company</span>
              <div className="v md">{fmtMoney(exHold)}</div>
              <span className="sub">The rest of its invoice</span>
            </div>
          </div>
        </div>
      </section>

      {/* For originators */}
      <section id="originators" style={{ padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'flex', flexWrap: 'wrap', gap: 64, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 420px', display: 'grid', gap: 24 }}>
            <span className="au-label freight">For originators</span>
            <h2 style={{ margin: 0, fontSize: 44, lineHeight: '50px', fontWeight: 300, letterSpacing: '-0.02em' }}>
              Fund more of your carriers’ invoices, without using your own cash.
            </h2>
            <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: 16, lineHeight: '24px' }}>
              For logistics platforms, fleet partners and finance firms that work with haulage companies. Register their invoices, and once our team has checked them, draw up to 85% in USDT to pay your carriers early. You earn a servicing fee for checking and collecting, and build a public track record as you go.
            </p>
            <a href="/originator" className="au-btn primary" style={{ justifySelf: 'start' }}>
              Open the originator app{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </a>
          </div>

          <div style={{ flex: '1 1 460px', minWidth: 0 }} className="au-scroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
              <thead>
                <tr>
                  <th style={{ padding: '14px 16px', textAlign: 'left', background: 'var(--surface-50)', borderBottom: '1px solid var(--line)', fontWeight: 500, color: 'var(--ink-3)', fontSize: 12 }} />
                  <th style={{ padding: '14px 16px', background: 'var(--brand)', color: 'var(--on-brand)', fontWeight: 600 }}>Audacity</th>
                  <th style={{ padding: '14px 16px', background: 'var(--surface-50)', borderBottom: '1px solid var(--line)', fontWeight: 500 }}>Your own cash</th>
                  <th style={{ padding: '14px 16px', background: 'var(--surface-50)', borderBottom: '1px solid var(--line)', fontWeight: 500 }}>Bank credit line</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map(([label, a, own, bank]) => (
                  <tr key={label}>
                    <th scope="row" style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)', textAlign: 'left', fontWeight: 500 }}>
                      {label}
                    </th>
                    <td style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)', textAlign: 'center', color: 'var(--positive)' }}>
                      {a}
                    </td>
                    <td style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)', textAlign: 'center', color: own === 'Yes' ? 'var(--positive)' : own === 'No' ? 'var(--ink-3)' : 'var(--ink-2)' }}>
                      {own}
                    </td>
                    <td style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)', textAlign: 'center', color: bank === 'No' ? 'var(--ink-3)' : 'var(--ink-2)' }}>
                      {bank}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Protections */}
      <section style={{ background: 'var(--surface-50)', padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'grid', gap: 32 }}>
          <div style={{ display: 'grid', gap: 12, maxWidth: 640 }}>
            <span className="au-label">Protections</span>
            <h2 style={{ margin: 0, fontSize: 44, lineHeight: '50px', fontWeight: 300, letterSpacing: '-0.02em' }}>
              Built so you can see every step.
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0 40px' }}>
            {protections.map((item) => (
              <div
                key={item.title}
                style={{ display: 'grid', gap: 10, alignContent: 'start', padding: '24px 0', borderTop: '1px solid var(--line)' }}
              >
                <span style={{ color: 'var(--brand)' }}>{item.icon}</span>
                <span style={{ fontWeight: 600 }}>{item.title}</span>
                <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink-2)' }}>{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Track record */}
      <section id="track-record" style={{ padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'flex', flexWrap: 'wrap', gap: 48 }}>
          <div style={{ flex: '1 1 360px', display: 'grid', gap: 20, alignContent: 'start' }}>
            <span className="au-label brand">Track record</span>
            <h2 style={{ margin: 0, fontSize: 44, lineHeight: '50px', fontWeight: 300, letterSpacing: '-0.02em' }}>
              Every invoice, in public.
            </h2>
            <p style={{ margin: 0, color: 'var(--ink-2)' }}>
              {fundedCount} invoices funded. {repaidCount} paid back. {lateCount} late and {defaultedCount} written off, both shown openly, because a track record only counts if it includes the hard days.
            </p>
            <a href="/investor/track" className="au-btn secondary" style={{ justifySelf: 'start' }}>
              See the full track record <IconExternal size="s14" />
            </a>
          </div>

          <div className="au-scroll" style={{ flex: '1 1 460px', minWidth: 0 }}>
            <table className="au-table" style={{ minWidth: 420 }}>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sampleInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                      Loading live testnet invoices…
                    </td>
                  </tr>
                ) : (
                  sampleInvoices.map((inv) => {
                    const st = invoiceStatusMeta(inv.status);
                    return (
                      <tr key={String(inv.id)}>
                        <td className="key">{inv.invoice_number || `INV-${inv.id}`}</td>
                        <td>{humanCustomerLabel(inv.shipper_id)}</td>
                        <td>
                          <span className={`au-chip ${st.chip}`}>{st.label}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" style={{ background: 'var(--surface-50)', padding: '96px 0' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'grid', gap: 24 }}>
          <h2 style={{ margin: 0, fontSize: 44, lineHeight: '50px', fontWeight: 300, letterSpacing: '-0.02em' }}>
            Questions
          </h2>
          <div>
            {FAQ_ITEMS.map((item) => (
              <details key={item.q} style={{ borderBottom: '1px solid var(--line)', padding: '20px 0' }}>
                <summary
                  style={{
                    cursor: 'pointer',
                    fontWeight: 500,
                    fontSize: 16,
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 16,
                    listStyle: 'none',
                  }}
                >
                  {item.q}
                  <span style={{ color: 'var(--ink-3)' }}>
                    <IconPlus size="s18" />
                  </span>
                </summary>
                <p style={{ margin: '12px 0 0', color: 'var(--ink-2)', maxWidth: 760 }}>
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ background: '#0C0D0F', color: '#C9D1E0', padding: '64px 0 40px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingLeft: 32, paddingRight: 32, display: 'grid', gap: 32 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, justifyContent: 'space-between', alignItems: 'center' }}>
            <a
              href="https://audacitydao.com"
              style={{
                display: 'inline-flex',
                gap: 10,
                alignItems: 'center',
                color: '#FFFFFF',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <img src={AUDACITY_MARK_LIGHT} alt="" style={{ height: 22 }} />
              Audacity
            </a>
            <div style={{ display: 'flex', gap: 24, fontSize: 14, flexWrap: 'wrap' }}>
              <a href="/investor/pools" style={{ color: '#C9D1E0', textDecoration: 'none' }}>Invoice pools</a>
              <a href="https://audacitydao.com/products" style={{ color: '#C9D1E0', textDecoration: 'none' }}>Truck pools</a>
              <a href="/investor/track" style={{ color: '#C9D1E0', textDecoration: 'none' }}>Track record</a>
              <a href="/admin" style={{ color: '#C9D1E0', textDecoration: 'none' }}>Admin</a>
            </div>
          </div>
          <p
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: '18px',
              color: '#9AA4B6',
              maxWidth: 900,
              borderTop: '1px solid rgba(255,255,255,.12)',
              paddingTop: 24,
            }}
          >
            Audacity Receivables is running on a test network with test money. No external security audit has been completed yet. Figures shown are from the test network. Returns are not guaranteed and you can lose money. Nothing here is investment advice.
          </p>
        </div>
      </footer>
    </div>
  );
}
