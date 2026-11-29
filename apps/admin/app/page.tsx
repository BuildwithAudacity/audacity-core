import {
  AppHeader, buildPoolOptions, Notice, StatusStrip, UiStyles, WalletButton, type PoolOption,
} from '@audacity/ui';
import { AdminConsole } from './console.tsx';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';

type Invoice = {
  id: string;
  pool: string;
  invoice_number: string;
  shipper_id: string;
  status: string;
  face_value: string;
  face_value_local: string;
  doc_hash: string;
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
    const rows = await poolsRes.json() as { address: string; asset: string; config_json?: { id?: string } }[];
    const config = await configRes.json() as {
      networkPassphrase?: string;
      registry?: string;
      ops?: string;
      admin?: string;
      pools?: string[];
    };
    const health = await healthRes.json() as { lag?: number };
    return {
      pools: buildPoolOptions(rows, config) as PoolOption[],
      invoices: await invoicesRes.json() as Invoice[],
      registry: config.registry ?? '',
      ops: config.ops ?? '',
      admin: config.admin ?? '',
      network: config.networkPassphrase ?? '',
      indexerLag: Number(health.lag ?? 0),
      error: null as string | null,
    };
  } catch (error) {
    return {
      pools: [] as PoolOption[], invoices: [] as Invoice[], registry: '', ops: '', admin: '',
      network: '', indexerLag: 0, error: String(error),
    };
  }
}

export default async function Page() {
  const { pools, invoices, registry, ops, admin, network, indexerLag, error } = await load();

  return (
    <main style={{ maxWidth: 1080, margin: '0 auto', padding: '40px 24px 80px' }}>
      <UiStyles />
      <AppHeader title="AudaCity Receivables" role="Admin" network={network}>
        <WalletButton />
      </AppHeader>
      <StatusStrip items={[
        { label: 'Indexer', value: indexerLag <= 5 ? 'up to date' : `${indexerLag} ledgers behind`, tone: indexerLag <= 5 ? 'success' : 'warning' },
        { label: 'Ops wallet', value: ops ? `${ops.slice(0, 8)}…` : 'not configured', tone: 'normal' },
        { label: 'Multisig', value: admin ? `${admin.slice(0, 8)}…` : 'not configured', tone: 'normal' },
      ]} />
      {error && <Notice>Indexer API unavailable: {error}</Notice>}
      <AdminConsole
        pools={pools}
        invoices={invoices}
        registry={registry}
        ops={ops}
        admin={admin}
        network={network}
        indexerLag={indexerLag}
      />
    </main>
  );
}
