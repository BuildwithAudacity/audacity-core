import { buildPoolOptions, Card, DataTable, Notice, PageShell, PoolBadge, StatusBadge, WalletButton, type PoolOption } from '@audacity/ui';
import { AdminActions } from './actions.tsx';
import { MultisigAdmin } from './multisig.tsx';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';

async function load() {
  try {
    const [poolsRes, invoicesRes, configRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/invoices`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
    ]);
    if (!poolsRes.ok || !invoicesRes.ok || !configRes.ok) throw new Error('API unavailable');
    const rows = await poolsRes.json() as { address: string; asset: string; config_json?: { id?: string } }[];
    const config = await configRes.json() as {
      assetLabels?: Record<string, string>; registry?: string; ops?: string;
      admin?: string; pools?: string[];
    };
    const poolOptions: PoolOption[] = buildPoolOptions(rows, config);
    return {
      pools: poolOptions,
      invoices: await invoicesRes.json() as {
        id: string; pool: string; shipper_id: string; status: string;
        face_value: string; advance: string; repaid: string;
      }[],
      registry: config.registry ?? '',
      ops: config.ops ?? '',
      admin: config.admin ?? '',
      error: null as string | null,
    };
  } catch (error) {
    return { pools: [] as PoolOption[], invoices: [] as any[], registry: '', ops: '', admin: '', error: String(error) };
  }
}

export default async function Page() {
  const { pools, invoices, registry, ops, admin, error } = await load();
  const pending = invoices.filter((i) => i.status === 'Registered' || i.status === 'Verified');
  const poolByAddress = new Map(pools.map((p) => [p.address, p]));
  const activeLabels = pools.filter((p) => !p.deprecated).map((p) => p.label);

  return (
    <PageShell title="Admin console" subtitle="Ops queue, epochs and risk actions. Transactions are signed in your wallet.">
      <div style={{ marginBottom: 20 }}><WalletButton /></div>
      {activeLabels.length > 0 && (
        <p style={{ fontSize: 12, color: '#166534', margin: '-12px 0 18px' }}>
          Active pools: {activeLabels.join(', ')}. Select the pool shown on an invoice before changing its status.
        </p>
      )}
      {error && <Notice>Indexer API unavailable: {error}</Notice>}

      <Card title="Ops queue">
        <DataTable
          headers={['ID', 'Shipper', 'Pool', 'Status', 'Face', 'Advance']}
          rows={pending.map((i) => [
            i.id, i.shipper_id,
            <PoolBadge
              key={`p-${i.id}`}
              label={poolByAddress.get(i.pool)?.label ?? i.pool.slice(0, 8)}
              address={i.pool}
              deprecated={poolByAddress.get(i.pool)?.deprecated ?? false}
            />,
            i.status, i.face_value, i.advance,
          ])}
        />
      </Card>

      <Card title="All invoices">
        <DataTable
          headers={['ID', 'Shipper', 'Pool', 'Status', 'Repaid']}
          rows={invoices.map((i) => [
            i.id, i.shipper_id,
            <PoolBadge
              key={`p-${i.id}`}
              label={poolByAddress.get(i.pool)?.label ?? i.pool.slice(0, 8)}
              address={i.pool}
              deprecated={poolByAddress.get(i.pool)?.deprecated ?? false}
            />,
            i.status, i.repaid,
          ])}
        />
      </Card>

      <Card title="Onchain actions">
        <AdminActions pools={pools} registry={registry} ops={ops} />
      </Card>

      <Card title="Admin multisig (two signatures)">
        <MultisigAdmin pools={pools} registry={registry} admin={admin} />
      </Card>

      <p style={{ color: '#9ca3af', fontSize: 12 }}>
        Status values: {Array.from(new Set(invoices.map((i) => i.status))).join(', ') || 'none'}
        {' '}<StatusBadge status="Funded" />
      </p>
    </PageShell>
  );
}
