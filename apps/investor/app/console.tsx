'use client';

import { useEffect, useState } from 'react';
import {
  ActionResult, Amount, Card, DataTable, EmptyState, errorMessage, Input, Label, NextStep,
  performAction, PoolSelect, Button, Select, SelectContent, SelectItem, SelectTrigger,
  SelectValue, compactUsd, fromSmallestUnits, StatBand, TableSection, toSmallestUnits,
  useWallet, VerifyIdentityButton, type PoolOption, type TxArg,
} from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Position = { tranche: string; shares: string };
type Vault = { address: string; tranche: string; symbol: string; name: string; decimals: number };
type InvestorRequest = {
  id: string; tranche: string; kind: string; amount: string;
  filled: string; status: string; day: string;
};
type Epoch = {
  epoch: string; pool_value: string; senior_value: string; junior_value: string;
  senior_price: string; junior_price: string;
};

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
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [requests, setRequests] = useState<InvestorRequest[]>([]);
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');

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

  useEffect(() => {
    let cancelled = false;
    if (!pool) return;
    void fetch(`${API_URL}/vaults?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<Vault[]> : [])
      .then((data) => { if (!cancelled) setVaults(data); })
      .catch(() => { if (!cancelled) setVaults([]); });
    return () => { cancelled = true; };
  }, [pool]);

  async function run(method: string, args: TxArg[], label: string, refreshAfter = false) {
    setResultHash('');
    try {
      setMessage(`Building ${label} transaction…`);
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract: pool, method, args, sign: wallet.sign });
      setResultHash(result.hash ?? '');
      setMessage(`${label} submitted${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
      if (refreshAfter && wallet.address) {
        const reqRes = await fetch(`${API_URL}/requests?pool=${encodeURIComponent(pool)}&wallet=${encodeURIComponent(wallet.address)}`, { cache: 'no-store' });
        if (reqRes.ok) setRequests(await reqRes.json() as InvestorRequest[]);
      }
    } catch (error) {
      setMessage(`Unable to ${label}. ${errorMessage(error)}`);
    }
  }

  const kycApproved = kycStatus !== 'Not approved yet' && kycStatus !== 'Not checked';
  const hasShares = positions.length > 0;
  const nextTarget = !kycApproved ? '' : hasShares ? 'cash-out' : 'invest';

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <NextStep
        sentence={!kycApproved
          ? kycStatus === 'Not checked'
            ? 'Verify your identity to start investing.'
            : 'Identity check received. Ops will approve your wallet next.'
          : hasShares
            ? `You hold ${positions.length} share type${positions.length === 1 ? '' : 's'}. Request cash-out at the next epoch close.`
            : 'Invest USDT to receive shares in this pool.'}
        reason={!kycApproved
          ? 'Identity checks and pool whitelisting are both required by the contract.'
          : 'Shares are issued when ops closes an epoch.'}
        action={!kycApproved
          ? <VerifyIdentityButton label={kycStatus === 'Not checked' ? 'Verify identity' : 'Check identity again'} />
          : <Button variant="primary" onClick={() => document.getElementById(nextTarget)?.scrollIntoView({ behavior: 'smooth' })}>
            {nextTarget === 'invest' ? 'Invest USDT' : 'Request cash-out'}
          </Button>}
      />
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') ? 'error' : message.includes('submitted') ? 'success' : 'info'}
        hash={resultHash}
      />

      <StatBand
        title="Your pool position"
        description="Shares settle at epoch close. Cash-out requests stay pending until then."
        stats={[
          {
            label: 'Safe shares',
            value: fromSmallestUnits(positions.find((p) => p.tranche === 'Senior')?.shares ?? 0, 2),
            hint: wallet.address ? undefined : 'Connect a wallet to see your shares.',
          },
          {
            label: 'Riskier shares',
            value: fromSmallestUnits(positions.find((p) => p.tranche === 'Junior')?.shares ?? 0, 2),
            hint: wallet.address ? undefined : 'Connect a wallet to see your shares.',
          },
          { label: 'Pending requests', value: requests.length },
          {
            label: 'Last epoch value',
            value: epochs.length ? compactUsd(epochs[0].pool_value) : '—',
            detail: epochs.length ? `${fromSmallestUnits(epochs[0].pool_value, 2)} USDT` : undefined,
          },
        ]}
      />

      <Card title="Choose a pool">
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 12px' }}>
          You can invest in more than one pool. Each pool has its own shares and epoch history.
        </p>
        <PoolSelect pools={pools} value={pool} onChange={setPool} />
      </Card>

      <TableSection
        title="Your position"
        description={`Identity: ${kycStatus}. Shares appear after the first epoch close.`}
      >
        <DataTable
          headers={['Share type', 'Shares']}
          numericColumns={[1]}
          rows={positions.map((p) => [p.tranche === 'Senior' ? 'Safe (Senior)' : 'Riskier (Junior)', <Amount key={p.tranche} value={p.shares} emphasis="large" />])}
          empty={<EmptyState title="No shares yet" hint="Invest USDT and wait for the next epoch close." />}
        />
      </TableSection>

      <TableSection
        title="Your share tokens"
        description="Receipt tokens in this pool. They are issued when an epoch closes."
      >
        <DataTable
          headers={['Token', 'Your balance', 'Receipt contract']}
          numericColumns={[1]}
          rows={vaults.map((vault) => {
            const shares = positions.find((p) => p.tranche === vault.tranche)?.shares ?? '0';
            const symbol = vault.symbol || (vault.tranche === 'Senior' ? 'SAFE' : 'RISK');
            return [
              <span key={`symbol-${vault.address}`}>
                <strong>{symbol}</strong>
                <span className="ml-2 text-[11px] text-muted-foreground">
                  {vault.tranche === 'Senior' ? 'Safe share' : 'Riskier share'}
                </span>
              </span>,
              <span key={`balance-${vault.address}`} className="tabular-nums">{fromSmallestUnits(shares, 2)}</span>,
              <a
                key={`address-${vault.address}`}
                href={`https://stellar.expert/explorer/testnet/contract/${vault.address}`}
                target="_blank"
                rel="noreferrer"
                className="underline"
                title={vault.address}
              >
                {vault.address.slice(0, 8)}…{vault.address.slice(-4)}
              </a>,
            ];
          })}
          empty={<EmptyState title="No share tokens yet" hint="Tokens appear after your first deposit settles." />}
        />
      </TableSection>

      <div id="invest">
      <Card title="Invest USDT">
        <div className="ui-form">
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
          Your USDT goes into the pool now. Shares are issued at the next epoch close.
        </p>
        <Label>Share type</Label>
        <Select value={tranche} onValueChange={(v) => { if (v === 'Senior' || v === 'Junior') setTranche(v); }}>
          <SelectTrigger className="w-full max-w-[420px]"><SelectValue>{tranche === "Senior" ? "Safe share (Senior)" : "Riskier share (Junior)"}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="Senior">Safe share (Senior)</SelectItem>
            <SelectItem value="Junior">Riskier share (Junior)</SelectItem>
          </SelectContent>
        </Select>
        <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: 0 }}>
          Safe shares have a steadier target return. Riskier shares take losses first but can earn more.
        </p>
        <Label htmlFor="invest-amount">Amount (USDT)</Label>
        <Input id="invest-amount" value={investAmount} onChange={(e) => setInvestAmount(e.target.value)} placeholder="1000.50" />
        <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: '6px 0 12px' }}>Enter USDT as a human amount.</p>
        <Button onClick={() => void run('request_deposit', [
          { type: 'address', value: wallet.address ?? '' },
          { type: 'enum', value: tranche },
          { type: 'i128', value: toSmallestUnits(investAmount) ?? '0' },
        ], 'invest', true)}>Invest USDT</Button>
        </div>
      </Card>
      </div>

      <div id="cash-out">
      <Card title="Request cash-out">
        <div className="ui-form">
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
          You can ask to take money out, but it only settles at the next epoch close.
        </p>
        <Label>Share type</Label>
        <Select value={tranche} onValueChange={(v) => { if (v === 'Senior' || v === 'Junior') setTranche(v); }}>
          <SelectTrigger className="w-full max-w-[420px]"><SelectValue>{tranche === "Senior" ? "Safe share (Senior)" : "Riskier share (Junior)"}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="Senior">Safe share (Senior)</SelectItem>
            <SelectItem value="Junior">Riskier share (Junior)</SelectItem>
          </SelectContent>
        </Select>
        <Label htmlFor="withdraw-shares">Number of shares</Label>
        <Input id="withdraw-shares" value={withdrawShares} onChange={(e) => setWithdrawShares(e.target.value)} placeholder="100" />
        <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: '6px 0 12px' }}>Shares are tokens, not USDT. One share token has 7 decimals.</p>
        <Button onClick={() => void run('request_withdraw', [
          { type: 'address', value: wallet.address ?? '' },
          { type: 'enum', value: tranche },
          { type: 'i128', value: toSmallestUnits(withdrawShares) ?? '0' },
        ], 'request cash-out', true)}>Request cash-out</Button>
        </div>
      </Card>
      </div>

      <TableSection
        title="Pending requests"
        description="Requests settle at the next epoch close."
      >
        <DataTable
          headers={['ID', 'Type', 'Share type', 'Amount', 'Status', 'Action']}
          numericColumns={[0, 3]}
          rows={requests.map((r) => [
            <span key={`id-${r.id}`} style={{ fontVariantNumeric: 'tabular-nums' }}>{r.id}</span>,
            r.kind === 'deposit' ? 'Invest' : 'Cash-out',
            r.tranche === 'Senior' ? 'Safe' : 'Riskier',
            <Amount key={`amt-${r.id}`} value={r.amount} />,
            r.status,
            <Button variant="ghost" key={`cancel-${r.id}`} onClick={() => void run('cancel_request', [{ type: 'u64', value: r.id }], 'cancel request', true)}>Cancel request</Button>,
          ])}
          empty={<EmptyState title="No pending requests" hint="Investments and cash-outs appear here until the next epoch close." />}
        />
      </TableSection>

      <TableSection
        title="Epoch history"
        description="Share prices and pool value at each epoch close."
      >
        <DataTable
          headers={['Epoch', 'Pool value', 'Safe value', 'Riskier value', 'Safe price', 'Riskier price']}
          numericColumns={[0, 1, 2, 3, 4, 5]}
          narrowCards={false}
          rows={epochs.map((e) => [
            e.epoch,
            <Amount key={`pv-${e.epoch}`} value={e.pool_value} />,
            <Amount key={`sv-${e.epoch}`} value={e.senior_value} />,
            <Amount key={`jv-${e.epoch}`} value={e.junior_value} />,
            <Amount key={`sp-${e.epoch}`} value={e.senior_price} digits={7} />,
            <Amount key={`jp-${e.epoch}`} value={e.junior_price} digits={7} />,
          ])}
          empty={<EmptyState title="No epochs yet" hint="An epoch appears after ops closes the first one." />}
        />
      </TableSection>

    </div>
  );
}
