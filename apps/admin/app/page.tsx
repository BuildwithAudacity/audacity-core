import { Card, DataTable, Notice, PageShell, StatusBadge, WalletButton } from '@audacity/ui';
import { AdminActions } from './actions.tsx';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';

async function load() {
  try {
    const [poolsRes, invoicesRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
    ]);
    if (!poolsRes.ok || !invoicesRes.ok) throw new Error('API unavailable');
    return {
      pools: await poolsRes.json() as { address: string; asset: string; created_at: string }[],
      invoices: await invoicesRes.json() as {
        id: string; shipper_id: string; status: string;
        face_value: string; advance: string; repaid: string;
      }[],
      error: null as string | null,
    };
  } catch (error) {
    return { pools: [] as { address: string; asset: string; created_at: string }[], invoices: [] as any[], error: String(error) };
  }
}

export default async function Page() {
  const { pools, invoices, error } = await load();
  const pending = invoices.filter((i) => i.status === 'Registered' || i.status === 'Verified');

  return (
    <PageShell title="Admin console" subtitle="Ops queue, epochs and risk actions. Transactions are signed in your wallet.">
      <div style={{ marginBottom: 20 }}><WalletButton /></div>
      {error && <Notice>Indexer API unavailable: {error}</Notice>}

      <Card title="Ops queue">
        <DataTable
          headers={['ID', 'Shipper', 'Status', 'Face', 'Advance']}
          rows={pending.map((i) => [i.id, i.shipper_id, i.status, i.face_value, i.advance])}
        />
      </Card>

      <Card title="All invoices">
        <DataTable
          headers={['ID', 'Shipper', 'Status', 'Repaid']}
          rows={invoices.map((i) => [i.id, i.shipper_id, i.status, i.repaid])}
        />
      </Card>

      <Card title="Onchain actions">
        <AdminActions defaultPool={pools[0]?.address ?? ''} />
      </Card>

      <p style={{ color: '#9ca3af', fontSize: 12 }}>
        Status values: {Array.from(new Set(invoices.map((i) => i.status))).join(', ') || 'none'}
        {' '}<StatusBadge status="Funded" />
      </p>
    </PageShell>
  );
}
