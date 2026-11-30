import {
  Amount, AppHeader, buildPoolOptions, Card, compactUsd, DataTable, EmptyState,
  fromSmallestUnits, Notice, PoolBadge, StatBand, StatusBadge, StatusStrip, UiStyles,
  WalletButton, type PoolOption,
} from '@audacity/ui';
import { OriginatorActions } from './actions.tsx';
import { FundInvoiceButton } from './fund-button.tsx';
import { OriginatorNextStep } from './next-step.tsx';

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
  let network = '';
  let defaultPool = '';
  let lag = 0;
  let poolRules = { minTenorDays: 30, maxTenorDays: 90 };
  let error: string | null = null;
  try {
    const [invoiceRes, poolRes, configRes, healthRes] = await Promise.all([
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
      fetch(`${API_URL}/health`, { cache: 'no-store' }),
    ]);
    invoices = await invoiceRes.json();
    const pools = await poolRes.json() as PoolRow[];
    const config = await configRes.json() as {
      networkPassphrase?: string;
      registry?: string;
      originator?: string;
      pools?: string[];
      originatorPools?: string[];
      defaultPool?: string;
      assetLabels?: Record<string, string>;
      poolRules?: { minTenorDays: number; maxTenorDays: number };
    };
    const health = await healthRes.json() as { lag?: number };
    poolOptions = buildPoolOptions(pools, config, config.originatorPools);
    registry = config.registry ?? '';
    originator = config.originator ?? '';
    network = config.networkPassphrase ?? '';
    defaultPool = config.defaultPool ?? '';
    lag = Number(health.lag ?? 0);
    if (config.poolRules) poolRules = config.poolRules;
  } catch (err) { error = String(err); }

  const poolByAddress = new Map(poolOptions.map((p) => [p.address, p]));
  const activeLabels = poolOptions.filter((p) => !p.deprecated).map((p) => p.label);

  return (
    <main style={{ maxWidth: 1440, margin: '0 auto', padding: '40px 24px 80px' }}>
      <UiStyles />
      <AppHeader title="AudaCity Receivables" role="Originator" network={network}>
        <WalletButton />
      </AppHeader>
      <StatusStrip items={[
        { label: 'Indexer', value: lag <= 5 ? 'up to date' : `${lag} ledgers behind`, tone: lag <= 5 ? 'success' : 'warning' },
        { label: 'Your pools', value: activeLabels.join(', ') || 'none assigned', tone: activeLabels.length ? 'success' : 'danger' },
        { label: 'Signing wallet', value: originator ? `${originator.slice(0, 8)}…` : 'not configured', tone: 'normal' },
      ]} />

      <StatBand
        title="Your receivables"
        description="Invoices you registered and the advance each one unlocked."
        stats={[
          { label: 'Invoices', value: invoices.length },
          {
            label: 'Funding received',
            value: compactUsd(invoices.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n)),
            detail: `${fromSmallestUnits(invoices.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n), 2)} USDT`,
          },
          {
            label: 'Repaid',
            value: compactUsd(invoices.reduce((sum, i) => sum + BigInt(i.repaid ?? 0), 0n)),
            detail: `${fromSmallestUnits(invoices.reduce((sum, i) => sum + BigInt(i.repaid ?? 0), 0n), 2)} USDT`,
          },
          { label: 'Ready to draw', value: invoices.filter((i) => i.status === 'Verified').length },
        ]}
      />
      {error && <Notice>Indexer API unavailable: {error}</Notice>}
      <OriginatorNextStep
        invoices={invoices}
        originator={originator}
        rules={poolRules}
        hasPool={activeLabels.length > 0}
        availablePools={poolOptions.filter((p) => !p.deprecated).map((p) => p.address)}
      />

      <Card title="My invoices">
        <DataTable
          headers={['ID', 'Customer', 'Pool', 'Status', 'Invoice amount', 'Funding received', 'Repaid', 'Action']}
          numericColumns={[0, 4, 5, 6]}
          rows={invoices.map((inv) => {
            const pool = poolByAddress.get(inv.pool);
            return [
              <span key={`id-${inv.id}`} className="tabular">{inv.id}</span>,
              inv.shipper_id,
              <PoolBadge
                key={`p-${inv.id}`}
                label={pool?.label ?? inv.pool.slice(0, 8)}
                address={inv.pool}
                deprecated={pool?.deprecated ?? false}
              />,
              <StatusBadge status={inv.status} key={`s-${inv.id}`} />,
              <Amount key={`f-${inv.id}`} value={inv.face_value} />,
              <Amount key={`a-${inv.id}`} value={inv.advance} />,
              <Amount key={`r-${inv.id}`} value={inv.repaid} />,
              <FundInvoiceButton
                key={`fund-${inv.id}`}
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
          empty={<EmptyState title="No invoices yet" hint="Register your first invoice below." />}
        />
        <p style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
          <StatusBadge status="Verified" /> = documents checked, ready to fund. Use Fund invoice on that row.
        </p>
      </Card>

      <div id="submit-invoice">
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
      </div>
    </main>
  );
}
