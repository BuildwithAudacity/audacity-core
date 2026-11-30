'use client';

import { useEffect, useState } from 'react';
import {
  ActionResult, Amount, Card, EmptyState, errorMessage, Input, Label, NextStep, performAction,
  PoolBadge, PoolSelect, Button, StatBand, StatusBadge, TableSection, Tabs,
  TabsContent, TabsList, TabsTrigger, useWallet, type PoolOption, type TxArg,
} from '@audacity/ui';
import { MultisigAdmin } from './multisig.tsx';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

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

type FxQuote = {
  rate: number;
  source: string;
  fetchedAt: string;
  note: string;
  stale?: boolean;
};

function toUnits(value: string): string | null {
  if (!/^\d+(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const padded = fraction.padEnd(7, '0').slice(0, 7);
  return (BigInt(whole) * 10_000_000n + BigInt(padded)).toString();
}

export function AdminConsole({
  pools,
  invoices,
  registry,
  ops,
  admin,
  network,
  indexerLag,
}: {
  pools: PoolOption[];
  invoices: Invoice[];
  registry: string;
  ops: string;
  admin: string;
  network: string;
  indexerLag: number;
}) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools.find((p) => !p.deprecated)?.address ?? pools[0]?.address ?? '');
  const [rate, setRate] = useState('1500');
  const [quote, setQuote] = useState<FxQuote | null>(null);
  const [customRate, setCustomRate] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rateStatus, setRateStatus] = useState('Loading live rate');
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [wallets, setWallets] = useState('');
  const [repayment, setRepayment] = useState('');
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const response = await fetch(`${API_URL}/fx-rate`, { cache: 'no-store' });
        const result = await response.json() as FxQuote & { error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
        setQuote(result);
        if (!customRate) setRate(String(result.rate));
        const time = result.fetchedAt.slice(11, 16);
        setRateStatus(`${result.stale ? 'Stale rate' : 'Live rate'}: ${result.source}, ${time} UTC.`);
      } catch (error) {
        if (!cancelled) setRateStatus(`Live rate unavailable. ${errorMessage(error)}`);
      }
    }
    void refresh();
    const timer = paused ? undefined : setInterval(() => { void refresh(); }, 60_000);
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [paused, customRate]);

  const wrongWallet = Boolean(wallet.address && ops && wallet.address !== ops);
  const selected = invoices.find((i) => String(i.id) === selectedId);

  // App-level gate: the ops console only renders for the configured ops wallet.
  if (wrongWallet) {
    return (
      <div className="rounded-xl border bg-muted/40 p-6">
        <p className="text-sm font-medium">This console is for the ops wallet.</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Connected: {wallet.address?.slice(0, 8)}… · Required: {ops.slice(0, 8)}…
          Use Switch account in the top bar to continue.
        </p>
      </div>
    );
  }

  async function run(contract: string, method: string, args: TxArg[], label: string) {
    setResultHash('');
    if (wrongWallet) { setMessage(`Switch to the ops wallet (${ops.slice(0, 8)}…) first.`); return; }
    if (!contract) { setMessage(`Unable to ${label}. No pool is configured.`); return; }
    try {
      setMessage(`Building ${label} transaction…`);
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract, method, args, sign: wallet.sign });
      setResultHash(result.hash ?? '');
      setMessage(`${label} submitted${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
    } catch (error) {
      setMessage(`Unable to ${label}. ${errorMessage(error)}`);
    }
  }

  const review = invoices.filter((i) => i.status === 'Registered' || i.status === 'Verified');
  const visible = showAll ? invoices : review;
  const poolByAddress = new Map(pools.map((p) => [p.address, p]));
  const nextVerify = review.find((i) => i.status === 'Registered');

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <NextStep
        sentence={nextVerify
          ? `Invoice ${nextVerify.id} is registered and needs document verification.`
          : 'All caught up. No invoices are waiting for review.'}
        reason={nextVerify
          ? 'Check the uploaded document, then confirm the live rate and sign with the ops wallet.'
          : 'New registered invoices will appear in the review table automatically.'}
        action={nextVerify ? (
          <Button
            variant="primary"
            disabled={wrongWallet || !Number(rate)}
            onClick={() => void run(registry, 'verify', [
              { type: 'u64', value: nextVerify.id },
              { type: 'i128', value: rate },
            ], `verify invoice ${nextVerify.id}`)}
          >
            Verify invoice {nextVerify.id}
          </Button>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Nothing to do right now.</span>
        )}
      />
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') || message.startsWith('Switch') ? 'error' : message.includes('submitted') ? 'success' : 'info'}
        hash={resultHash}
      />

      <StatBand
        title="Pool operations"
        description="What needs your attention before any signature is made."
        stats={[
          { label: 'Waiting review', value: review.length },
          { label: 'Registered', value: invoices.filter((i) => i.status === 'Registered').length },
          { label: 'Funded', value: invoices.filter((i) => i.status === 'Funded').length },
          { label: 'Late / defaulted', value: invoices.filter((i) => i.status === 'Late' || i.status === 'Defaulted').length },
        ]}
      />

      <Card title="Pool context">
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 8px' }}>
          Used for whitelisting, epoch close and admin multisig. Invoice actions use the pool shown on the invoice.
        </p>
        <PoolSelect pools={pools} value={pool} onChange={setPool} />
      </Card>

      <TableSection
        title="Invoices to review"
        description="Registered and verified invoices waiting for ops."
      >
        <Tabs value={showAll ? 'all' : 'queue'} onValueChange={(v) => { if (v !== null) setShowAll(v === 'all'); }}>
          <TabsList>
            <TabsTrigger value="queue">Review queue</TabsTrigger>
            <TabsTrigger value="all">All invoices</TabsTrigger>
          </TabsList>
          <TabsContent value={showAll ? 'all' : 'queue'}>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '8px 0 14px' }}>
          {showAll ? 'All indexed invoices.' : 'Registered and verified invoices waiting for ops.'}
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>
              {['ID', 'Customer', 'Pool', 'Status', 'USDT value', 'Fingerprint', 'Action'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '8px 10px', background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {visible.map((i) => {
                const p = poolByAddress.get(i.pool);
                return (
                  <tr key={i.id}>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', fontVariantNumeric: 'tabular-nums' }}>
                      {i.id}
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>{i.shipper_id}</td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                      <PoolBadge
                        label={p?.label ?? i.pool.slice(0, 8)}
                        address={i.pool}
                        deprecated={p?.deprecated ?? false}
                      />
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}><StatusBadge status={i.status} /></td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}><Amount value={i.face_value} /></td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                      <span title={i.doc_hash}>{i.doc_hash.slice(0, 10)}…</span>
                    </td>
                    <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Button
                          disabled={wrongWallet || i.status !== 'Registered' || !Number(rate)}
                          onClick={() => void run(registry, 'verify', [
                            { type: 'u64', value: i.id },
                            { type: 'i128', value: rate },
                          ], `verify invoice ${i.id}`)}
                        >Verify invoice</Button>
                        <Button onClick={() => setSelectedId(String(i.id))}>Select for risk</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr><td colSpan={7} style={{ padding: 12 }}>
                  <EmptyState title="Nothing in this view" hint={showAll ? 'No indexed invoices yet.' : 'No registered or verified invoices waiting for review.'} />
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
          </TabsContent>
        </Tabs>
      </TableSection>

      <Card title="Exchange rate">
        <div className="ui-form">
          <Label htmlFor="fx-rate">NGN per USDT</Label>
          <Input
            id="fx-rate"
            value={rate}
            onChange={(e) => { setRate(e.target.value); setCustomRate(true); }}
            aria-describedby="fx-rate-help"
          />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: customRate ? 'var(--warning-text)' : 'var(--success-text)' }}>
              {customRate ? 'Custom rate' : 'Live rate'}
            </span>
            {customRate && <Button variant="ghost" onClick={() => { setCustomRate(false); if (quote) setRate(String(quote.rate)); }}>Use live rate again</Button>}
            <Button variant="ghost" onClick={() => setPaused((v) => !v)}>{paused ? 'Resume live updates' : 'Pause live updates'}</Button>
          </div>
          <p id="fx-rate-help" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
            {rateStatus}{quote ? ` ${quote.note}.` : ''} Ops reviews this rate and signs it with the verify transaction.
          </p>
        </div>
      </Card>

      <Card title="Whitelist wallets">
        <div className="ui-form">
        <Label htmlFor="wallets">Wallet addresses</Label>
        <Input
          id="wallets"
          value={wallets}
          onChange={(e) => setWallets(e.target.value)}
          aria-describedby="wallets-help"
        />
        <p id="wallets-help" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '6px 0 12px' }}>
          Separate addresses with commas. Only KYC-passed wallets should be added.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button onClick={() => void run(pool, 'whitelist', [{ type: 'address[]', value: wallets }], 'whitelist wallets')}>Whitelist wallets</Button>
          <Button variant="danger" onClick={() => void run(pool, 'unwhitelist', [{ type: 'address[]', value: wallets }], 'remove wallets')}>Remove from whitelist</Button>
        </div>
        </div>
      </Card>

      <Card title="Close epoch">
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 12px' }}>
          Settle pending deposits and withdrawals and price both tranche shares for the selected pool.
        </p>
        <Button onClick={() => void run(pool, 'close_epoch', [], 'close epoch')}>Close epoch</Button>
      </Card>

      <Card title="Risk and repayments">
        {selected ? (
          <>
            <p style={{ fontSize: 13, margin: '0 0 12px' }}>
              Invoice <strong>{selected.invoice_number}</strong> (ID {selected.id}) in{' '}
              {poolByAddress.get(selected.pool)?.label ?? selected.pool.slice(0, 8)} — {selected.status}.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              <Button disabled={wrongWallet} onClick={() => void run(selected.pool, 'mark_late', [{ type: 'u64', value: selected.id }], `flag invoice ${selected.id} late`)}>Mark late</Button>
              <Button variant="danger" disabled={wrongWallet} onClick={() => void run(selected.pool, 'mark_default', [{ type: 'u64', value: selected.id }], `flag invoice ${selected.id} defaulted`)}>Mark default</Button>
            </div>
            <div className="ui-form">
            <Label htmlFor="repayment">USDT received from shipper</Label>
            <Input
              id="repayment"
              value={repayment}
              onChange={(e) => setRepayment(e.target.value)}
              aria-describedby="repayment-help"
              placeholder="1000.50"
            />
            <p id="repayment-help" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
              Enter USDT as a human amount. The app converts it to the 7-decimal unit the contract expects.
            </p>
            <Button
              disabled={wrongWallet || toUnits(repayment) === null}
              onClick={() => {
                const amount = toUnits(repayment);
                if (amount === null) return;
                void run(selected.pool, 'post_repayment', [
                  { type: 'u64', value: selected.id },
                  { type: 'i128', value: amount },
                  { type: 'string', value: 'ops-posted' },
                ], `post repayment for invoice ${selected.id}`);
              }}
            >Post repayment</Button>
            </div>
          </>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            Select an invoice from the table above to flag it late/default or post a repayment.
          </p>
        )}
      </Card>

      <Card title="Admin multisig (two signatures)">
        <MultisigAdmin pool={pool} registry={registry} admin={admin} />
      </Card>
    </div>
  );
}
