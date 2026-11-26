import { Card, DataTable, Notice, PageShell, WalletButton } from '@audacity/ui';
import { InvestorActions } from './actions.tsx';

export const dynamic = 'force-dynamic';
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

export default async function Page() {
  let pools: any[] = [];
  let epochs: any[] = [];
  let error: string | null = null;
  try {
    const p = await fetch(`${API_URL}/pools`, { cache: 'no-store' });
    pools = await p.json();
    if (pools[0]?.address) {
      const e = await fetch(`${API_URL}/epochs?pool=${encodeURIComponent(pools[0].address)}`, { cache: 'no-store' });
      if (e.ok) epochs = await e.json();
    }
  } catch (err) { error = String(err); }

  return (
    <PageShell title="Investor app" subtitle="Request deposits and withdrawals; positions settle at epoch close.">
      <div style={{ marginBottom: 20 }}><WalletButton /></div>
      {error && <Notice>Indexer API unavailable: {error}</Notice>}

      <Card title="Epoch history">
        <DataTable
          headers={['Epoch', 'Pool value', 'Senior value', 'Junior value', 'Senior price', 'Junior price']}
          rows={epochs.map((e) => [e.epoch, e.pool_value, e.senior_value, e.junior_value, e.senior_price, e.junior_price])}
        />
      </Card>

      <Card title="Requests">
        <InvestorActions defaultPool={pools[0]?.address ?? ''} />
      </Card>
    </PageShell>
  );
}
