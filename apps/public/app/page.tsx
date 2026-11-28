import { PoolBadge } from '@audacity/ui';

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
  face_value: string;
  advance: string;
  repaid: string;
};

function units(value: unknown): string {
  const n = BigInt((value ?? 0) as string | number | bigint);
  const scale = 10_000_000n;
  const whole = n / scale;
  const frac = n % scale;
  if (frac === 0n) return whole.toString();
  return `${whole}.${frac.toString().padStart(7, '0').replace(/0+$/, '')}`;
}

async function load() {
  try {
    const [poolsRes, invoicesRes, configRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
    ]);
    if (!poolsRes.ok || !invoicesRes.ok || !configRes.ok) throw new Error('API returned an error');
    const pools = (await poolsRes.json()) as Pool[];
    const invoices = (await invoicesRes.json()) as Invoice[];
    const config = (await configRes.json()) as {
      assetLabels?: Record<string, string>;
      pools?: string[];
    };
    return {
      pools, invoices, assetLabels: config.assetLabels ?? {},
      activePools: config.pools ?? [], error: null as string | null,
    };
  } catch (error) {
    return {
      pools: [] as Pool[], invoices: [] as Invoice[], assetLabels: {},
      activePools: [] as string[], error: String(error),
    };
  }
}

export default async function Page() {
  const { pools, invoices, assetLabels, activePools, error } = await load();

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

  return (
    <main>
      <h1>AudaCity Receivables</h1>
      <p className="sub">Public track record, rebuilt from onchain events.</p>
      {activeLabels.length > 0 && (
        <p style={{ fontSize: 12, color: '#166534', margin: '-12px 0 18px' }}>
          Active pools: {activeLabels.join(', ')}. Grey pool labels are old contracts kept for history.
        </p>
      )}

      {error && (
        <div className="empty">
          Live onchain data is unavailable right now. Refresh the page to try again.
        </div>
      )}

      <div className="cards">
        <div className="card"><span className="num">{pools.length}</span><span className="label">Pools</span></div>
        <div className="card"><span className="num">{invoices.length}</span><span className="label">Invoices</span></div>
        <div className="card"><span className="num">{funded}</span><span className="label">Invoices funded</span></div>
        <div className="card"><span className="num">{repaid}</span><span className="label">Repaid</span></div>
        <div className="card"><span className="num">{late + defaulted}</span><span className="label">Overdue / written off</span></div>
      </div>

      <h2>Originator track record</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Originator</th><th>Invoices funded</th><th>Repaid</th><th>Overdue</th><th>Written off</th><th className="num">Funding paid (USDT)</th></tr></thead>
          <tbody>
            {Array.from(byOriginator.entries()).map(([originator, list]) => (
              <tr key={originator}>
                <td>{originator}</td>
                <td>{list.filter((i) => i.status !== 'Registered' && i.status !== 'Rejected').length}</td>
                <td>{list.filter((i) => i.status === 'Repaid').length}</td>
                <td>{list.filter((i) => i.status === 'Late').length}</td>
                <td>{list.filter((i) => i.status === 'Defaulted').length}</td>
                <td className="num">
                  {units(list.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n).toString())}
                </td>
              </tr>
            ))}
            {!byOriginator.size && <tr><td colSpan={6}>No invoices yet. Invoices appear here after an originator registers one.</td></tr>}
          </tbody>
        </table>
      </div>

      <h2>Pools</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Pool</th><th>Asset</th><th>Asset contract</th><th>Created (ledger)</th></tr></thead>
          <tbody>
            {pools.map((pool) => (
              <tr key={pool.address}>
                <td>{pool.config_json?.id ?? pool.address}</td>
                <td>{assetLabels[pool.asset] ?? 'Asset'}</td>
                <td style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{pool.asset}</td>
                <td>{String(pool.created_at)}</td>
              </tr>
            ))}
            {!pools.length && <tr><td colSpan={4}>No pools yet. Pools appear here after the factory creates them.</td></tr>}
          </tbody>
        </table>
      </div>

      <h2>Recent invoices</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Originator</th><th>Customer</th><th>Pool</th><th>Status</th><th className="num">Invoice amount</th><th className="num">Funding received</th><th className="num">Repaid</th></tr></thead>
          <tbody>
            {invoices.slice(-20).reverse().map((inv) => (
              <tr key={inv.id}>
                <td>{String(inv.id)}</td>
                <td>{inv.originator}</td>
                <td>{inv.shipper_id}</td>
                <td>
                  {poolInfo.has(inv.pool) ? (
                    <PoolBadge
                      label={poolInfo.get(inv.pool)!.label}
                      address={inv.pool}
                      deprecated={poolInfo.get(inv.pool)!.deprecated}
                    />
                  ) : inv.pool.slice(0, 8)}
                </td>
                <td><span className={`badge ${inv.status}`}>{inv.status}</span></td>
                <td className="num">{units(inv.face_value)}</td>
                <td className="num">{units(inv.advance)}</td>
                <td className="num">{units(inv.repaid)}</td>
              </tr>
            ))}
            {!invoices.length && <tr><td colSpan={8}>No invoices yet. Registered invoices appear here once the indexer catches up.</td></tr>}
          </tbody>
        </table>
      </div>

      <footer>All figures are derived from indexed contract events. Chain data is authoritative.</footer>
    </main>
  );
}
