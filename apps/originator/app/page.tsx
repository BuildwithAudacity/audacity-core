import {
  Amount, AppShell, buildPoolOptions, compactUsd, DataTable, EmptyState,
  fromSmallestUnits, Notice, PoolBadge, StatBand, StatusBadge, TableSection,
  UiStyles, VerifyIdentityButton, WalletButton, type PoolOption,
} from '@audacity/ui';
import { FundInvoiceButton } from './fund-button.tsx';
import { OriginatorNextStep } from './next-step.tsx';
import { SubmitInvoiceProvider, SubmitInvoiceTrigger } from './submit-drawer.tsx';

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
    <AppShell
      role="Originator"
      indexerLag={lag}
      signingWallet={originator}
      wallet={<WalletButton />}
    >
      <UiStyles />

      <StatBand
        title="Your receivables"
        description="Invoices you registered and the advance each one unlocked."
        stats={[
          { label: 'Invoices', value: invoices.length },
          { label: 'Ready to draw', value: invoices.filter((i) => i.status === 'Verified').length },
          {
            label: 'Funding received',
            value: compactUsd(invoices.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n)),
            detail: `${fromSmallestUnits(invoices.reduce((sum, i) => sum + BigInt(i.advance ?? 0), 0n), 2)} USDT`,
            dividerBefore: true,
          },
          {
            label: 'Repaid',
            value: compactUsd(invoices.reduce((sum, i) => sum + BigInt(i.repaid ?? 0), 0n)),
            detail: `${fromSmallestUnits(invoices.reduce((sum, i) => sum + BigInt(i.repaid ?? 0), 0n), 2)} USDT`,
          },
        ]}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, margin: '-16px 0 0' }}>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
          Automatic invoice verification through the API is coming soon. Ops checks each document by hand today.
        </p>
        <VerifyIdentityButton label="Verify originator identity" />
      </div>

      <SubmitInvoiceProvider
        form={{
          pools: poolOptions,
          registry,
          originator,
          rules: poolRules,
          defaultPool,
        }}
      >
      {error && <Notice>Indexer API unavailable: {error}</Notice>}
      {!registry && <Notice>The registry address was not returned by the API. Check the API configuration.</Notice>}
      <OriginatorNextStep
        invoices={invoices}
        originator={originator}
        rules={poolRules}
        hasPool={activeLabels.length > 0}
        availablePools={poolOptions.filter((p) => !p.deprecated).map((p) => p.address)}
      />

      <TableSection
        title="My invoices"
        description="Every invoice you registered and what it has unlocked."
        actions={<SubmitInvoiceTrigger>Submit an invoice</SubmitInvoiceTrigger>}
      >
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
          empty={<EmptyState title="No invoices yet" hint="Use Submit an invoice above to register your first one." />}
        />
        <p style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
          <StatusBadge status="Verified" /> = documents checked, ready to fund. Use Fund invoice on that row.
        </p>
      </TableSection>
      </SubmitInvoiceProvider>
    </AppShell>
  );
}
