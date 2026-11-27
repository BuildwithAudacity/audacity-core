import { buildPoolOptions, Card, DataTable, Notice, PageShell, StatusBadge, WalletButton, type PoolOption } from '@audacity/ui';
import { OriginatorActions } from './actions.tsx';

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
      assetLabels?: Record<string, string>;
    };
    poolOptions = buildPoolOptions(pools, config);
    registry = config.registry ?? '';
    originator = config.originator ?? '';
  } catch (err) { error = String(err); }

  return (
    <PageShell title="Originator app" subtitle="Upload invoices, register them onchain and draw advances.">
      <div style={{ marginBottom: 20 }}><WalletButton /></div>
      {error && <Notice>Indexer API unavailable: {error}</Notice>}

      <Card title="My invoices">
        <DataTable
          headers={['ID', 'Shipper', 'Status', 'Face', 'Advance', 'Repaid']}
          rows={invoices.map((inv) => [inv.id, inv.shipper_id, inv.status, inv.face_value, inv.advance, inv.repaid])}
        />
        <p style={{ color: '#9ca3af', fontSize: 12 }}><StatusBadge status="Verified" /> = documents checked, ready to fund</p>
      </Card>

      <Card title="Submit an invoice">
        {!registry && <Notice>The registry contract address was not returned by the API. Check the API configuration.</Notice>}
        <OriginatorActions pools={poolOptions} registry={registry} originator={originator} />
      </Card>
    </PageShell>
  );
}
