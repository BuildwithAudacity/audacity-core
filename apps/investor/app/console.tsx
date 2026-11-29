'use client';

import { useEffect, useState } from 'react';
import {
  DataTable, errorMessage, fromSmallestUnits, performAction, PoolSelect, toSmallestUnits, useWallet,
  type PoolOption, type TxArg,
} from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Position = { tranche: string; shares: string };
type InvestorRequest = {
  id: string; tranche: string; kind: string; amount: string;
  filled: string; status: string; day: string;
};
type Epoch = {
  epoch: string; pool_value: string; senior_value: string; junior_value: string;
  senior_price: string; junior_price: string;
};

function NumberCell({ value, digits = 4 }: { value: string; digits?: number }) {
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{fromSmallestUnits(value, digits)}</span>;
}

export function InvestorConsole({
  pools,
  epochs,
  network,
}: {
  pools: PoolOption[];
  epochs: Epoch[];
  network: string;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools.find((p) => !p.deprecated)?.address ?? pools[0]?.address ?? '');
  const [tranche, setTranche] = useState<'Senior' | 'Junior'>('Senior');
  const [investAmount, setInvestAmount] = useState('1000');
  const [withdrawShares, setWithdrawShares] = useState('100');
  const [kycStatus, setKycStatus] = useState('Not checked');
  const [positions, setPositions] = useState<Position[]>([]);
  const [requests, setRequests] = useState<InvestorRequest[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      if (!wallet.address || !pool) return;
      try {
        const [posRes, reqRes, kycRes] = await Promise.all([
          fetch(`${API_URL}/positions?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address!)}`, { cache: 'no-store' }),
          fetch(`${API_URL}/requests?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address!)}`, { cache: 'no-store' }),
          fetch(`${API_URL}/kyc/${encodeURIComponent(wallet.address!)}`, { cache: 'no-store' }),
        ]);
        if (cancelled) return;
        if (posRes.ok) setPositions(await posRes.json() as Position[]);
        if (reqRes.ok) setRequests(await reqRes.json() as InvestorRequest[]);
        setKycStatus(kycRes.ok ? ((await kycRes.json() as { status?: string }).status ?? 'passed') : 'Not approved yet');
      } catch (error) {
        if (!cancelled) setMessage(`Unable to load investor data. ${errorMessage(error)}`);
      }
    }
    void refresh();
    return () => { cancelled = true; };
  }, [pool, wallet.address]);

  async function run(method: string, args: TxArg[], label: string, refreshAfter = false) {
    try {
      setMessage(`Building ${label} transaction…`);
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract: pool, method, args, sign: wallet.sign });
      setMessage(`${label} submitted. Transaction ${result.hash ?? result.status ?? 'accepted'}`);
      if (refreshAfter && wallet.address) {
        const reqRes = await fetch(`${API_URL}/requests?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address)}`, { cache: 'no-store' });
        if (reqRes.ok) setRequests(await reqRes.json() as InvestorRequest[]);
      }
    } catch (error) {
      setMessage(`Unable to ${label}. ${errorMessage(error)}`);
    }
  }

  const card = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 };
  const heading = { fontSize: 16, margin: '0 0 14px' };
  const muted = { fontSize: 12, color: '#6b7280', margin: '0 0 12px' };

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#6b7280' }}>
        <span>Network: <strong>{network.includes('Test') ? 'Testnet' : network}</strong></span>
        <span>Identity: <strong>{kycStatus}</strong></span>
        <span>Wallet: <strong>{wallet.address?.slice(0, 8) ?? 'not connected'}</strong></span>
      </section>

      <section style={card}>
        <h2 style={heading}>Choose a pool</h2>
        <p style={muted}>You can invest in more than one pool. Each pool has its own shares and epoch history.</p>
        <PoolSelect pools={pools} value={pool} onChange={setPool} />
      </section>

      <section style={card}>
        <h2 style={heading}>Your position</h2>
        <p style={muted}>Shares appear after the first epoch close settles your investment.</p>
        <DataTable
          headers={['Share type', 'Shares']}
          rows={positions.map((p) => [p.tranche === 'Senior' ? 'Safe (Senior)' : 'Riskier (Junior)', <NumberCell key={p.tranche} value={p.shares} />])}
          empty="No shares yet. Invest USDT and wait for the next epoch close."
        />
      </section>

      <section style={card}>
        <h2 style={heading}>Invest USDT</h2>
        <p style={muted}>Your USDT goes into the pool now. Shares are issued at the next epoch close.</p>
        <label>Share type
          <select value={tranche} onChange={(e) => setTranche(e.target.value as 'Senior' | 'Junior')}>
            <option value="Senior">Safe share (Senior)</option>
            <option value="Junior">Riskier share (Junior)</option>
          </select>
        </label>
        <p style={{ fontSize: 11, color: '#6b7280', margin: '4px 0 12px' }}>
          Safe shares have a steadier target return. Riskier shares take losses first but can earn more.
        </p>
        <label htmlFor="invest-amount">Amount (USDT)</label>
        <input id="invest-amount" value={investAmount} onChange={(e) => setInvestAmount(e.target.value)} placeholder="1000.50" />
        <p style={{ fontSize: 11, color: '#6b7280', margin: '6px 0 12px' }}>Enter USDT as a human amount.</p>
        <button onClick={() => void run('request_deposit', [
          { type: 'address', value: wallet.address ?? '' },
          { type: 'symbol', value: tranche },
          { type: 'i128', value: toSmallestUnits(investAmount) ?? '0' },
        ], 'invest', true)}>Invest USDT</button>
      </section>

      <section style={card}>
        <h2 style={heading}>Request cash-out</h2>
        <p style={muted}>You can ask to take money out, but it only settles at the next epoch close.</p>
        <label>Share type
          <select value={tranche} onChange={(e) => setTranche(e.target.value as 'Senior' | 'Junior')}>
            <option value="Senior">Safe share (Senior)</option>
            <option value="Junior">Riskier share (Junior)</option>
          </select>
        </label>
        <label htmlFor="withdraw-shares" style={{ display: 'block', marginTop: 12 }}>Number of shares</label>
        <input id="withdraw-shares" value={withdrawShares} onChange={(e) => setWithdrawShares(e.target.value)} placeholder="100" />
        <p style={{ fontSize: 11, color: '#6b7280', margin: '6px 0 12px' }}>Shares are tokens, not USDT. One share token has 7 decimals.</p>
        <button onClick={() => void run('request_withdraw', [
          { type: 'address', value: wallet.address ?? '' },
          { type: 'symbol', value: tranche },
          { type: 'i128', value: toSmallestUnits(withdrawShares) ?? '0' },
        ], 'request cash-out', true)}>Request cash-out</button>
      </section>

      <section style={card}>
        <h2 style={heading}>Pending requests</h2>
        <DataTable
          headers={['ID', 'Type', 'Share type', 'Amount', 'Status', 'Action']}
          rows={requests.map((r) => [
            <span key={`id-${r.id}`} style={{ fontVariantNumeric: 'tabular-nums' }}>{r.id}</span>,
            r.kind === 'deposit' ? 'Invest' : 'Cash-out',
            r.tranche === 'Senior' ? 'Safe' : 'Riskier',
            <NumberCell key={`amt-${r.id}`} value={r.amount} />,
            r.status,
            <button key={`cancel-${r.id}`} onClick={() => void run('cancel_request', [{ type: 'u64', value: r.id }], 'cancel request', true)}>Cancel request</button>,
          ])}
          empty="No pending requests."
        />
      </section>

      <section style={card}>
        <h2 style={heading}>Epoch history</h2>
        <DataTable
          headers={['Epoch', 'Pool value', 'Safe value', 'Riskier value', 'Safe price', 'Riskier price']}
          rows={epochs.map((e) => [
            e.epoch,
            <NumberCell key={`pv-${e.epoch}`} value={e.pool_value} />,
            <NumberCell key={`sv-${e.epoch}`} value={e.senior_value} />,
            <NumberCell key={`jv-${e.epoch}`} value={e.junior_value} />,
            <NumberCell key={`sp-${e.epoch}`} value={e.senior_price} digits={7} />,
            <NumberCell key={`jp-${e.epoch}`} value={e.junior_price} digits={7} />,
          ])}
          empty="No epochs yet. An epoch appears after ops closes the first one."
        />
      </section>

      <p role="status" aria-live="polite" style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>{message}</p>
    </div>
  );
}
