import { buildPoolOptions, Card, DataTable, Notice, PageShell, PoolBadge, StatusBadge, WalletButton, type PoolOption } from '@audacity/ui';
import { OriginatorActions } from './actions.tsx';
import { FundInvoiceButton } from './fund-button.tsx';

export const dynamic = 'force-dynamic';
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

type PoolRow = {
  address: string;
  asset: string;
  config_json?: { id?: string };
};

export default async function Page() {
  let invoices: any[] = [];
  let poolOptions: PoolOption[] = [];
  let registry = '';
  let originator = '';
  let defaultPool = '';
  let poolRules = { minTenorDays: 30, maxTenorDays: 90 };
  let error: string | null = null;
  try {
    const [invoiceRes, poolRes, configRes] = await Promise.all([
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
    ]);
    invoices = await invoiceRes.json();
    const pools = await poolRes.json() as PoolRow[];
    const config = await configRes.json() as {
      registry?: string;
      originator?: string;
      pools?: string[];
      originatorPools?: string[];
      defaultPool?: string;
      assetLabels?: Record<string, string>;
      poolRules?: { minTenorDays: number; maxTenorDays: number };
    };
    poolOptions = buildPoolOptions(pools, config, config.originatorPools);
    registry = config.registry ?? '';
    originator = config.originator ?? '';
    defaultPool = config.defaultPool ?? '';
    if (config.poolRules) poolRules = config.poolRules;
  } catch (err) { error = String(err); }

  const poolByAddress = new Map(poolOptions.map((p) => [p.address, p]));
  const activeLabels = poolOptions.filter((p) => !p.deprecated).map((p) => p.label);

  return (
    <PageShell title="Originator app" subtitle="Upload invoices, register them onchain and draw advances.">
      <div style={{ marginBottom: 20 }}><WalletButton /></div>
      {activeLabels.length > 0 && (
        <p style={{ fontSize: 12, color: '#166534', margin: '-12px 0 18px' }}>
          Your pools: {activeLabels.join(', ')}. Pools not assigned to you are hidden.
        </p>
      )}
      {!activeLabels.length && !error && (
        <Notice>No pool is assigned to this originator yet. Ask admin to add one before registering invoices.</Notice>
      )}
      {error && <Notice>Indexer API unavailable: {error}</Notice>}

      <Card title="My invoices">
        <DataTable
          headers={['ID', 'Customer', 'Pool', 'Status', 'Invoice amount', 'Funding received', 'Repaid', 'Action']}
          rows={invoices.map((inv) => {
            const pool = poolByAddress.get(inv.pool);
            return [
              inv.id, inv.shipper_id,
              <PoolBadge
                key={`p-${inv.id}`}
                label={pool?.label ?? inv.pool.slice(0, 8)}
                address={inv.pool}
                deprecated={pool?.deprecated ?? false}
              />,
              <StatusBadge status={inv.status} key={`s-${inv.id}`} />,
              inv.face_value, inv.advance, inv.repaid,
              <FundInvoiceButton
                key={`f-${inv.id}`}
                pool={inv.pool}
                id={String(inv.id)}
                originator={originator}
                status={inv.status}
                issueDate={inv.issue_date}
                dueDate={inv.due_date}
                rules={poolRules}
              />,
            ];
          })}
          empty="No invoices yet. Register your first invoice below."
        />
        <p style={{ color: '#9ca3af', fontSize: 12 }}>
          <StatusBadge status="Verified" /> = documents checked, ready to fund. Use Fund invoice on that row.
        </p>
      </Card>

      <Card title="Submit an invoice">
        {!registry && <Notice>The registry contract address was not returned by the API. Check the API configuration.</Notice>}
        <OriginatorActions
          pools={poolOptions}
          registry={registry}
          originator={originator}
          rules={poolRules}
          defaultPool={defaultPool}
        />
      </Card>
    </PageShell>
  );
}
