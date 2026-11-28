import { buildPoolOptions, Card, DataTable, Notice, PageShell, WalletButton, type PoolOption } from '@audacity/ui';
import { InvestorActions } from './actions.tsx';

export const dynamic = 'force-dynamic';
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

type PoolRow = { address: string; asset: string; config_json?: { id?: string } };

export default async function Page() {
  let poolOptions: PoolOption[] = [];
  let firstActive: PoolOption | undefined;
  let epochs: any[] = [];
  let error: string | null = null;
  try {
    const [poolRes, configRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
    ]);
    const rows = await poolRes.json() as PoolRow[];
    const config = await configRes.json() as {
      assetLabels?: Record<string, string>; pools?: string[];
    };
    poolOptions = buildPoolOptions(rows, config);
    firstActive = poolOptions.find((p) => !p.deprecated) ?? poolOptions[0];
    if (firstActive?.address) {
      const e = await fetch(`${API_URL}/epochs?pool=${encodeURIComponent(firstActive.address)}`, { cache: 'no-store' });
      if (e.ok) epochs = await e.json();
    }
  } catch (err) { error = String(err); }

  return (
    <PageShell title="Investor app" subtitle="Request deposits and withdrawals; positions settle at epoch close.">
      <div style={{ marginBottom: 20 }}><WalletButton /></div>
      {firstActive && (
        <p style={{ fontSize: 12, color: '#166534', margin: '-12px 0 18px' }}>
          Epoch history shows {firstActive.label} ({firstActive.address.slice(0, 8)}…), the active pool.
          Use the pool selector below to switch to another active pool.
        </p>
      )}
      {error && <Notice>Indexer API unavailable: {error}</Notice>}

      <Card title="Epoch history">
        <DataTable
          headers={['Epoch', 'Pool value', 'Senior value', 'Junior value', 'Senior price', 'Junior price']}
          rows={epochs.map((e) => [e.epoch, e.pool_value, e.senior_value, e.junior_value, e.senior_price, e.junior_price])}
          empty="No epochs yet. An epoch appears after ops closes the first one."
        />
      </Card>

      <Card title="Requests">
        <InvestorActions pools={poolOptions} />
      </Card>
    </PageShell>
  );
}
