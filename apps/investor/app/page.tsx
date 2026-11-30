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

export default async function Page() {
  let poolOptions: PoolOption[] = [];
  let epochs: Epoch[] = [];
  let network = '';
  let lag = 0;
  let error: string | null = null;
  try {
    const [poolRes, configRes, healthRes] = await Promise.all([
      fetch(`${API_URL}/pools`, { cache: 'no-store' }),
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
      fetch(`${API_URL}/health`, { cache: 'no-store' }),
    ]);
    const health = await healthRes.json() as { lag?: number };
    lag = Number(health.lag ?? 0);
    const rows = await poolRes.json() as PoolRow[];
    const config = await configRes.json() as {
      assetLabels?: Record<string, string>; pools?: string[]; networkPassphrase?: string;
    };
    network = config.networkPassphrase ?? '';
    poolOptions = buildPoolOptions(rows, config);
    const firstActive = poolOptions.find((p) => !p.deprecated) ?? poolOptions[0];
    if (firstActive?.address) {
      const e = await fetch(`${API_URL}/epochs?pool=${encodeURIComponent(firstActive.address)}`, { cache: 'no-store' });
      if (e.ok) epochs = await e.json() as Epoch[];
    }
  } catch (err) { error = String(err); }

  return (
    <AppShell role="Investor" indexerLag={lag} wallet={<WalletButton />}>
      <UiStyles />
      {error && <Notice>Indexer API unavailable: {error}</Notice>}
      <InvestorConsole pools={poolOptions} epochs={epochs} network={network} />
    </AppShell>
  );
}
