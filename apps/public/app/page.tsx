import {
  Amount, AppHeader, AppearanceMenu, Card, DataTable, EmptyState, fromSmallestUnits,
  PoolBadge, StatBand, StatusBadge, StatusStrip, TrendCard, UiStyles,
} from '@audacity/ui';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';

type Pool = {
  address: string;
  asset: string;
  created_at: string | number;
  config_json?: { id?: string };
};
type Invoice = {
  id: string | number;
  pool: string;
  originator: string;
  shipper_id: string;
  status: string;
  issue_date: string | number;
  face_value: string;
  advance: string;
  repaid: string;
};

async function load() {
  try {
    const [poolsRes, invoicesRes, configRes, healthRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
      fetch(`${API_URL}/health`, { cache: 'no-store' }),
    ]);
    if (!poolsRes.ok || !invoicesRes.ok || !configRes.ok || !healthRes.ok) throw new Error('API unavailable');
    const pools = await poolsRes.json() as Pool[];
    const invoices = await invoicesRes.json() as Invoice[];
    const config = await configRes.json() as {
      networkPassphrase?: string; assetLabels?: Record<string, string>; pools?: string[];
    };
    const health = await healthRes.json() as { lag?: number };
    return {
      pools, invoices,
      network: config.networkPassphrase ?? '',
      assetLabels: config.assetLabels ?? {},
      activePools: config.pools ?? [],
      lag: Number(health.lag ?? 0),
      error: null as string | null,
    };
  } catch (error) {
    return {
      pools: [] as Pool[], invoices: [] as Invoice[], network: '', assetLabels: {},
      activePools: [] as string[], lag: 0, error: String(error),
    };
  }
}

export default async function Page({ searchParams }: {
  searchParams: Promise<{ range?: string }>;
}) {
  const [{ range }, { pools, invoices, network, assetLabels, activePools, lag, error }] = await Promise.all([
    searchParams, load(),
  ]);
  const selectedRange = range === '30' || range === '90' ? range : 'all';

  const poolInfo = new Map(pools.map((p) => {
    const deprecated = activePools.length > 0 && !activePools.includes(p.address);
    return [p.address, { label: p.config_json?.id ?? p.address.slice(0, 8), deprecated }] as const;
  }));
  const activeLabels = pools
    .filter((p) => activePools.includes(p.address))
    .map((p) => p.config_json?.id ?? p.address.slice(0, 8));

  const byOriginator = new Map<string, Invoice[]>();
  for (const inv of invoices) {
    const list = byOriginator.get(inv.originator) ?? [];
    list.push(inv);
    byOriginator.set(inv.originator, list);
  }

  const funded = invoices.filter((i) => i.status !== 'Registered' && i.status !== 'Rejected').length;
  const repaid = invoices.filter((i) => i.status === 'Repaid').length;
  const late = invoices.filter((i) => i.status === 'Late').length;
  const defaulted = invoices.filter((i) => i.status === 'Defaulted').length;

  // Real indexed history: cumulative advance and repayment by invoice issue date.
  const latestIssue = Math.max(0, ...invoices.map((i) => Number(i.issue_date) || 0));
  const windowSeconds = selectedRange === 'all' ? Infinity : Number(selectedRange) * 86_400;
  const dated = invoices
    .filter((i) => windowSeconds === Infinity || latestIssue - (Number(i.issue_date) || 0) <= windowSeconds)
    .sort((a, b) => (Number(a.issue_date) || 0) - (Number(b.issue_date) || 0));
  const fundingSeries: Array<{ date: string; value: number }> = [];
  const repaymentSeries: Array<{ date: string; value: number }> = [];
  let runningAdvance = 0;
  let runningRepaid = 0;
  for (const invoice of dated) {
    runningAdvance += Number(invoice.advance) || 0;
    runningRepaid += Number(invoice.repaid) || 0;
    const date = new Date((Number(invoice.issue_date) || 0) * 1000).toLocaleDateString(undefined, {
      month: 'short', day: 'numeric',
    });
    fundingSeries.push({ date, value: runningAdvance });
    repaymentSeries.push({ date, value: runningRepaid });
  }

  const poolRows = pools.map((pool) => {
    const list = invoices.filter((i) => i.pool === pool.address);
    const paid = list.reduce((sum, i) => sum + (Number(i.advance) || 0), 0);
    const repaid = list.reduce((sum, i) => sum + (Number(i.repaid) || 0), 0);
    return {
      address: pool.address,
      label: poolInfo.get(pool.address)?.label ?? pool.address.slice(0, 8),
      deprecated: poolInfo.get(pool.address)?.deprecated ?? false,
      asset: assetLabels[pool.asset] ?? pool.asset,
      count: list.filter((i) => i.status !== 'Registered' && i.status !== 'Rejected').length,
      paid,
      repaid,
      rate: paid ? `${((repaid / paid) * 100).toFixed(1)}%` : '—',
      problems: list.filter((i) => i.status === 'Late' || i.status === 'Defaulted').length,
    };
  });

  const thStyle = {
    textAlign: 'left' as const, padding: '10px 12px', background: 'var(--bg-muted)',
    color: 'var(--text-secondary)', fontSize: 11, fontWeight: 600, letterSpacing: '0.05em',
  };
  const thNum = { ...thStyle, textAlign: 'right' as const };
  const tdStyle = { padding: '10px 12px', borderBottom: '1px solid var(--border)' };
  const tdNum = { ...tdStyle, textAlign: 'right' as const, fontWeight: 500, fontVariantNumeric: 'tabular-nums' };

  return (
    <main style={{ maxWidth: 1440, margin: '0 auto', padding: '40px 24px 80px' }}>
      <UiStyles />
      <AppHeader title="AudaCity Receivables" role="Public" network={network}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <a
            href="http://localhost:3012"
            className="bg-primary rounded-md px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Get started
          </a>
          <AppearanceMenu />
        </div>
      </AppHeader>

      <section style={{
        background: 'var(--bg-surface)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius-card)', padding: 24, marginBottom: 20,
      }}
      >
        <span style={{
          background: 'var(--success-bg)', color: 'var(--success-text)',
          borderRadius: 'var(--radius-badge)', padding: '2px 8px', fontSize: 11,
        }}
        >Live on Stellar testnet</span>
        <h2 style={{ fontSize: 30, lineHeight: 1.2, margin: '16px 0 8px', letterSpacing: '-0.02em' }}>
          Freight invoices become working capital on Stellar.
        </h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 720 }}>
          An originator uploads a bill, ops verifies it, investors fund the pool, and the advance is paid onchain.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 20 }}>
          {['1 Register', '2 Verify', '3 Draw advance', '4 Repay'].map((step) => (
            <span key={step} style={{
              background: 'var(--bg-muted)', borderRadius: 'var(--radius-badge)',
              padding: '4px 10px', fontSize: 12,
            }}
            >{step}</span>
          ))}
        </div>
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 20 }}>
        {[
          ['Originator', 'Register and fund invoices', 'http://localhost:3012'],
          ['Admin', 'Verify invoices and run ops', 'http://localhost:3011'],
          ['Investor', 'Invest USDT and receive shares', 'http://localhost:3013'],
        ].map(([label, description, href]) => (
          <a key={label} href={href} style={{
            display: 'block', background: 'var(--bg-surface)', border: '1px solid var(--border)',
            borderRadius: 'var(--radius-card)', padding: 16, color: 'var(--text-primary)',
            textDecoration: 'none',
          }}
          >
            <strong style={{ display: 'block' }}>{label}</strong>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{description}</span>
          </a>
        ))}
      </section>

      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 20px' }}>
        See a recorded run on the public{' '}
        <a href="https://stellar.expert/explorer/testnet/tx/b3ab6ed5e5381e1af96f3eaff771c4ec9e9936e62f77b6d94e102efdb7935f38" target="_blank" rel="noreferrer">
          testnet transaction
        </a>.
      </p>

      <StatusStrip items={[
        { label: 'Indexer', value: lag <= 5 ? 'up to date' : `${lag} ledgers behind`, tone: lag <= 5 ? 'success' : 'warning' },
        { label: 'Active pools', value: activeLabels.join(', ') || 'none', tone: 'normal' },
        { label: 'Source', value: 'indexed contract events', tone: 'normal' },
      ]} />

      {error && (
        <Card title="Data unavailable">
          <EmptyState
            title="Live onchain data is unavailable"
            hint="Refresh the page to try again. The chain is authoritative; the index may just be catching up."
          />
        </Card>
      )}

      <StatBand
        title="Freight receivables, onchain"
        description="Every number below comes from indexed contract events. The chain is the source of truth."
        stats={[
          { label: 'Pools', value: pools.length },
          { label: 'Invoices funded', value: funded },
          { label: 'Repaid', value: repaid, hint: `${late + defaulted} invoice${late + defaulted === 1 ? '' : 's'} are overdue or written off.` },
          { label: 'Funding paid (USDT)', value: fromSmallestUnits(invoices.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n), 0) },
        ]}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: 12, margin: '0 0 14px' }}>
        <div>
          <h2 style={{ fontSize: 22, margin: 0, letterSpacing: '-0.02em' }}>Protocol</h2>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '4px 0 0' }}>
            Cumulative funding and repayments from indexed invoices.
          </p>
        </div>
        <nav aria-label="Time range" style={{ display: 'flex', gap: 4, border: '1px solid var(--border)', borderRadius: 8, padding: 4 }}>
          {([['all', 'All time'], ['90', '90 days'], ['30', '30 days']] as const).map(([value, label]) => (
            <a
              key={value}
              href={`?range=${value}`}
              aria-current={selectedRange === value ? 'page' : undefined}
              style={{
                fontSize: 12, padding: '5px 10px', borderRadius: 6, textDecoration: 'none',
                background: selectedRange === value ? 'var(--primary)' : 'transparent',
                color: selectedRange === value ? 'var(--primary-foreground)' : 'var(--text-secondary)',
              }}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16, marginBottom: 20 }}>
        <TrendCard
          title="Funding advanced"
          value={`${fromSmallestUnits(fundingSeries[fundingSeries.length - 1]?.value ?? 0, 0)} USDT`}
          change={dated.length ? `+${dated.length} invoices this period` : null}
          data={fundingSeries}
          hint="Cumulative advance paid to originators over the selected period."
        />
        <TrendCard
          title="Repayments received"
          value={`${fromSmallestUnits(repaymentSeries[repaymentSeries.length - 1]?.value ?? 0, 0)} USDT`}
          change={dated.some((i) => Number(i.repaid) > 0) ? `+${dated.filter((i) => Number(i.repaid) > 0).length} repaid` : null}
          data={repaymentSeries}
          hint="Cumulative USDT repaid into the pools over the selected period."
        />
      </div>

      <Card title="All pools">
        <DataTable
          headers={['Pool', 'Asset', 'Invoices funded', 'Funding paid (USDT)', 'Repaid (USDT)', 'Repayment rate', 'Late / written off']}
          numericColumns={[2, 3, 4, 5, 6]}
          rows={poolRows.map((row) => [
            <PoolBadge key={row.address} label={row.label} address={row.address} deprecated={row.deprecated} />,
            row.asset,
            row.count,
            fromSmallestUnits(row.paid, 0),
            fromSmallestUnits(row.repaid, 0),
            row.rate,
            row.problems,
          ])}
          empty={<EmptyState title="No pools yet" hint="Pools appear here once ops creates them onchain." />}
        />
      </Card>

      <Card title="Originator track record">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>
              {['Originator', 'Invoices funded', 'Repaid', 'Overdue', 'Written off', 'Funding paid (USDT)'].map((h, i) => (
                <th key={h} style={i === 0 ? thStyle : thNum}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {Array.from(byOriginator.entries()).map(([originator, list]) => (
                <tr key={originator}>
                  <td style={tdStyle} title={originator}>{originator}</td>
                  <td style={tdNum}>{list.filter((i) => i.status !== 'Registered' && i.status !== 'Rejected').length}</td>
                  <td style={tdNum}>{list.filter((i) => i.status === 'Repaid').length}</td>
                  <td style={tdNum}>{list.filter((i) => i.status === 'Late').length}</td>
                  <td style={tdNum}>{list.filter((i) => i.status === 'Defaulted').length}</td>
                  <td style={tdNum}>
                    <Amount value={list.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n).toString()} />
                  </td>
                </tr>
              ))}
              {!byOriginator.size && (
                <tr><td colSpan={6} style={tdStyle}>
                  <EmptyState title="No invoices yet" hint="Invoices appear here after an originator registers one." />
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Pools">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>{['Pool', 'Asset', 'Asset contract', 'Created (ledger)'].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr></thead>
            <tbody>
              {pools.map((pool) => (
                <tr key={pool.address}>
                  <td style={tdStyle}>
                    <PoolBadge
                      label={pool.config_json?.id ?? pool.address.slice(0, 8)}
                      address={pool.address}
                      deprecated={activePools.length > 0 && !activePools.includes(pool.address)}
                    />
                  </td>
                  <td style={tdStyle}>{assetLabels[pool.asset] ?? 'Asset'}</td>
                  <td style={{ ...tdStyle, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{pool.asset}</td>
                  <td className="tabular" style={tdStyle}>{String(pool.created_at)}</td>
                </tr>
              ))}
              {!pools.length && (
                <tr><td colSpan={4} style={tdStyle}>
                  <EmptyState title="No pools yet" hint="Pools appear here after the factory creates them." />
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Recent invoices">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>
              {['ID', 'Originator', 'Customer', 'Pool', 'Status', 'Invoice amount', 'Funding received', 'Repaid'].map((h, i) => (
                <th key={h} style={[0, 5, 6, 7].includes(i) ? thNum : thStyle}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {invoices.slice(-20).reverse().map((inv) => (
                <tr key={inv.id}>
                  <td style={tdNum}>{String(inv.id)}</td>
                  <td style={tdStyle} title={inv.originator}>{inv.originator.slice(0, 8)}…</td>
                  <td style={tdStyle}>{inv.shipper_id}</td>
                  <td style={tdStyle}>
                    {poolInfo.has(inv.pool) ? (
                      <PoolBadge
                        label={poolInfo.get(inv.pool)!.label}
                        address={inv.pool}
                        deprecated={poolInfo.get(inv.pool)!.deprecated}
                      />
                    ) : inv.pool.slice(0, 8)}
                  </td>
                  <td style={tdStyle}><StatusBadge status={inv.status} /></td>
                  <td style={tdNum}><Amount value={inv.face_value} /></td>
                  <td style={tdNum}><Amount value={inv.advance} /></td>
                  <td style={tdNum}><Amount value={inv.repaid} /></td>
                </tr>
              ))}
              {!invoices.length && (
                <tr><td colSpan={8} style={tdStyle}>
                  <EmptyState title="No invoices yet" hint="Registered invoices appear here once the indexer catches up." />
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
        All figures are derived from indexed contract events. Chain data is authoritative.
      </p>
    </main>
  );
}
