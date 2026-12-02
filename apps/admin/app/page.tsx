import {
  AppShell, buildPoolOptions, Notice, UiStyles, WalletButton, type PoolOption,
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
  due_date: string;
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
      factory?: string;
      ops?: string;
      admin?: string;
      pools?: string[];
    };
    const health = await healthRes.json() as { lag?: number };
    return {
      pools: buildPoolOptions(rows, config) as PoolOption[],
      invoices: await invoicesRes.json() as Invoice[],
      registry: config.registry ?? '',
      factory: config.factory ?? '',
      ops: config.ops ?? '',
      admin: config.admin ?? '',
      network: config.networkPassphrase ?? '',
      indexerLag: Number(health.lag ?? 0),
      error: null as string | null,
    };
  } catch (error) {
    return {
      pools: [] as PoolOption[], invoices: [] as Invoice[], registry: '', factory: '', ops: '', admin: '',
      network: '', indexerLag: 0, error: String(error),
    };
  }
}

export default async function Page() {
  const { pools, invoices, registry, factory, ops, admin, network, indexerLag, error } = await load();

  return (
    <AppShell
      role="Admin"
      indexerLag={indexerLag}
      signingWallet={ops}
      signingLabel="Ops wallet"
      wallet={<WalletButton />}
    >
      <UiStyles />
      {error && <Notice>Indexer API unavailable: {error}</Notice>}
      <AdminConsole
        pools={pools}
        invoices={invoices}
        registry={registry}
        factory={factory}
        ops={ops}
        admin={admin}
        network={network}
        indexerLag={indexerLag}
      />
    </AppShell>
  );
}
