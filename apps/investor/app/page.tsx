import {
  AppShell, buildPoolOptions, Notice, UiStyles, WalletButton, type PoolOption,
} from '@audacity/ui';
import { InvestorConsole } from './console.tsx';

export const dynamic = 'force-dynamic';
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

type PoolRow = { address: string; asset: string; config_json?: { id?: string } };
type Epoch = {
  epoch: string; pool_value: string; senior_value: string; junior_value: string;
  senior_price: string; junior_price: string;
};
type Fx = { rate: number; source?: string; fetchedAt?: string };
type Stats = {
  funded: string; repaid: string; late: string; defaulted: string; funded_amount: string;
};
type InvoiceRow = {
  id: string; pool: string; invoice_number: string; status: string;
  face_value: string; issue_date: string; due_date: string;
};

export default async function Page() {
  let poolOptions: PoolOption[] = [];
  let epochs: Epoch[] = [];
  let network = '';
  let lag = 0;
  let fx: Fx | null = null;
  let stats: Stats | null = null;
  let sampleInvoice: InvoiceRow | null = null;
  let poolAsset = '';
  let error: string | null = null;
  try {
    const [poolRes, configRes, healthRes, fxRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
      fetch(`${API_URL}/health`, { cache: 'no-store' }),
      fetch(`${API_URL}/fx-rate`, { cache: 'no-store' }),
    ]);
    const health = await healthRes.json() as { lag?: number };
    lag = Number(health.lag ?? 0);
    const rows = await poolRes.json() as PoolRow[];
    const config = await configRes.json() as {
      assetLabels?: Record<string, string>; pools?: string[];
      networkPassphrase?: string; originator?: string; defaultPool?: string; poolAsset?: string;
    };
    network = config.networkPassphrase ?? '';
    poolAsset = config.poolAsset ?? '';
    if (fxRes.ok) fx = await fxRes.json() as Fx;
    poolOptions = buildPoolOptions(rows, config);
    const firstActive = poolOptions.find((p) => !p.deprecated) ?? poolOptions[0];
    if (firstActive?.address) {
      const [e, s, inv] = await Promise.all([
        fetch(`${API_URL}/epochs?pool=${encodeURIComponent(firstActive.address)}`, { cache: 'no-store' }),
        config.originator
          ? fetch(`${API_URL}/stats/${encodeURIComponent(config.originator)}`, { cache: 'no-store' })
          : Promise.resolve(null),
        config.originator
          ? fetch(`${API_URL}/invoices?originator=${encodeURIComponent(config.originator)}`, { cache: 'no-store' })
          : Promise.resolve(null),
      ]);
      if (e.ok) epochs = await e.json() as Epoch[];
      if (s?.ok) stats = await s.json() as Stats;
      if (inv?.ok) {
        const invoices = await inv.json() as InvoiceRow[];
        sampleInvoice = invoices
          .filter((i) => i.status === 'Repaid' && i.pool === firstActive.address)
          .sort((a, b) => Number(b.id) - Number(a.id))[0] ?? null;
      }
    }
  } catch (err) { error = String(err); }

  return (
    <AppShell role="Investor" indexerLag={lag} wallet={<WalletButton />}>
      <UiStyles />
      {error && <Notice>Indexer API unavailable: {error}</Notice>}
      <InvestorConsole pools={poolOptions} epochs={epochs} network={network} fx={fx} stats={stats} sampleInvoice={sampleInvoice} poolAsset={poolAsset} />
    </AppShell>
  );
}
