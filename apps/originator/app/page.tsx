import { Card, DataTable, Notice, PageShell, StatusBadge, WalletButton } from '@audacity/ui';
import { OriginatorActions } from './actions.tsx';

export const dynamic = 'force-dynamic';
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

export default async function Page() {
  let invoices: any[] = [];
  let pools: any[] = [];
  let error: string | null = null;
  try {
    const [i, p] = await Promise.all([
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
    ]);
    invoices = await i.json();
    pools = await p.json();
  } catch (e) { error = String(e); }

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
        <OriginatorActions defaultPool={pools[0]?.address ?? ''} />
      </Card>
    </PageShell>
  );
}
