'use client';

import { useEffect, useState } from 'react';
import {
  ActionResult, Advanced, Button, buildUnsignedXdr, combineAndSubmit, Dialog, DialogClose,
  DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, errorMessage,
  Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useWallet, type TxArg,
} from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type ActionKey = 'pause' | 'unpause' | 'upgrade' | 'migrate' | 'set_params' | 'create_pool';
type Target = 'pool' | 'registry' | 'factory';

const ADDRESS_FIELDS = new Set([
  'asset', 'originator', 'admin', 'ops', 'keeper', 'payout_address',
  'servicer_address', 'protocol_address',
]);
const BPS_FIELDS = new Set([
  'advance_rate_bps', 'discount_rate_bps', 'senior_target_rate_bps',
  'servicing_fee_bps', 'protocol_fee_bps', 'min_junior_ratio_bps',
  'concentration_cap_bps', 'deposit_cap_per_wallet',
]);
const U32_FIELDS = new Set([
  'cycle_days', 'min_tenor_days', 'max_tenor_days',
  'late_after_days', 'default_after_days', 'late_threshold_count',
]);

/** Turn a live /pool-config response into typed descriptors the API can encode. */
function describeConfig(config: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (Array.isArray(value)) result[key] = { type: 'string[]', value };
    else if (ADDRESS_FIELDS.has(key)) result[key] = { type: 'address', value: String(value) };
    else if (BPS_FIELDS.has(key) || (typeof value === 'string' && /^\d{5,}$/.test(value))) {
      result[key] = { type: 'i128', value: String(value) };
    } else if (U32_FIELDS.has(key) || (typeof value === 'number')) {
      result[key] = { type: 'u32', value: String(value) };
    } else {
      result[key] = { type: 'string', value: String(value) };
    }
  }
  return result;
}

export function MultisigAdmin({
  pool,
  registry,
  factory,
  admin,
}: {
  pool: string;
  registry: string;
  factory: string;
  admin: string;
}) {
  const wallet = useWallet();
  const [action, setAction] = useState<ActionKey>('pause');
  const [target, setTarget] = useState<Target>('pool');
  const [wasmHash, setWasmHash] = useState('');
  const [version, setVersion] = useState('2');
  const [configJson, setConfigJson] = useState('{}');
  const [poolId, setPoolId] = useState('');
  const [poolOriginator, setPoolOriginator] = useState('');
  const [poolAsset, setPoolAsset] = useState('');
  const [poolSalt, setPoolSalt] = useState('');
  const [assetOptions, setAssetOptions] = useState<Array<{ address: string; label: string }>>([]);
  const [unsigned, setUnsigned] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [sig1, setSig1] = useState('');
  const [sig2, setSig2] = useState('');
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');

  useEffect(() => {
    void fetch(`${API_URL}/config`, { cache: 'no-store' })
      .then((r) => r.ok ? r.json() as Promise<Record<string, any>> : null)
      .then((cfg) => {
        if (!cfg) return;
        const assets = [
          cfg.poolAsset ? { address: String(cfg.poolAsset), label: 'Mock USDT' } : null,
          cfg.secondTestAsset ? { address: String(cfg.secondTestAsset), label: 'TESTUSD' } : null,
        ].filter(Boolean) as Array<{ address: string; label: string }>;
        setAssetOptions(assets);
        if (assets.length && !poolAsset) setPoolAsset(assets[0].address);
      })
      .catch(() => {});
  }, [poolAsset]);

  const contract = target === 'registry' ? registry : target === 'factory' ? factory : pool;

  function argsFor(): TxArg[] {
    switch (action) {
      case 'pause': return [{ type: 'bool', value: true }];
      case 'unpause': return [{ type: 'bool', value: false }];
      case 'upgrade': return [{ type: 'bytes32', value: wasmHash }];
      case 'migrate': return [{ type: 'u32', value: version }];
      case 'set_params': return [{ type: 'struct', value: JSON.parse(configJson) }];
      case 'create_pool': return [];
    }
  }

  async function createPoolArgs(): Promise<TxArg[]> {
    if (!poolId.trim() || !/^G[A-Z2-7]{55}$/.test(poolOriginator.trim())) {
      throw new Error('Enter a pool id and a valid originator wallet address.');
    }
    const [cfgRes, liveRes] = await Promise.all([
      fetch(`${API_URL}/config`, { cache: 'no-store' }),
      fetch(`${API_URL}/pool-config?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' }),
    ]);
    if (!cfgRes.ok || !liveRes.ok) throw new Error('Unable to load pool settings from the API.');
    const cfg = await cfgRes.json() as Record<string, any>;
    const live = await liveRes.json() as Record<string, any>;
    const num = (value: unknown, fallback: string) => String(value ?? fallback);
    const config: Record<string, unknown> = {
      id: poolId.trim(),
      asset: poolAsset || cfg.poolAsset || '',
      originator: poolOriginator.trim(),
      admin: cfg.admin || '',
      ops: cfg.ops || '',
      keeper: cfg.keeper || '',
      advance_rate_bps: num(live.advance_rate_bps, '8500'),
      discount_rate_bps: num(live.discount_rate_bps, '1200'),
      senior_target_rate_bps: num(live.senior_target_rate_bps, '1000'),
      servicing_fee_bps: num(live.servicing_fee_bps, '100'),
      protocol_fee_bps: num(live.protocol_fee_bps, '50'),
      cycle_days: num(live.cycle_days, '30'),
      min_tenor_days: num(live.min_tenor_days, '30'),
      max_tenor_days: num(live.max_tenor_days, '90'),
      min_junior_ratio_bps: num(live.min_junior_ratio_bps, '1500'),
      late_after_days: num(live.late_after_days, '30'),
      default_after_days: num(live.default_after_days, '90'),
      late_threshold_count: num(live.late_threshold_count, '2'),
      concentration_cap_bps: num(live.concentration_cap_bps, '3500'),
      deposit_cap_per_wallet: num(live.deposit_cap_per_wallet, '20000000000000'),
      approved_shippers: ['SHIP-A', 'SHIP-B', 'SHIP-C'],
      payout_address: live.payout_address || poolOriginator.trim(),
      servicer_address: live.servicer_address || cfg.ops || '',
      protocol_address: live.protocol_address || cfg.admin || '',
    };
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, '0')).join('');
    setPoolSalt(salt);
    return [
      { type: 'struct', value: describeConfig(config) },
      { type: 'bytes32', value: salt },
    ];
  }

  async function build() {
    if (action === 'create_pool') setTarget('factory');
    const destination = action === 'create_pool' ? factory : contract;
    if (!destination || !admin) { setMessage('Unable to build the transaction. No admin address or contract is configured.'); return; }
    try {
      setMessage('Building transaction…');
      const args = action === 'create_pool' ? await createPoolArgs() : argsFor();
      const built = await buildUnsignedXdr({
        apiUrl: API_URL, source: admin, contract: destination,
        method: action === 'set_params' ? 'set_params' : action, args,
      });
      setUnsigned(built.xdr);
      setPassphrase(built.networkPassphrase);
      setSig1(''); setSig2('');
      setMessage(action === 'create_pool'
        ? 'Pool creation ready. After it confirms, assign the new pool in the card above.'
        : 'Transaction ready. Sign it with the first admin key.');
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function signFirst() {
    if (!unsigned) { setMessage('Build the transaction first.'); return; }
    try {
      const signed = await wallet.sign(unsigned, passphrase);
      setSig1(signed);
      setMessage(`First signature added by ${wallet.address?.slice(0, 8) ?? 'wallet'}. Switch to the second admin key.`);
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function signSecond() {
    if (!sig1) { setMessage('Add the first signature first.'); return; }
    try {
      setMessage('Switching account. Choose the second admin key in Varial.');
      await wallet.switchAccount();
      const signed = await wallet.sign(unsigned, passphrase);
      setSig2(signed);
      setMessage(`Second signature added by ${wallet.address?.slice(0, 8) ?? 'wallet'}. Combine and submit.`);
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function finish() {
    if (!sig1 || !sig2) { setMessage('Two signatures are required before this action can be submitted.'); return; }
    try {
      setMessage('Combining signatures and submitting…');
      const result = await combineAndSubmit(API_URL, [sig1, sig2]);
      setResultHash(result.hash ?? '');
      setMessage(`${action.replace(/_/g, ' ')} submitted${result.hash ? '' : ` — ${result.status ?? 'accepted'}`}`);
      setUnsigned(''); setSig1(''); setSig2('');
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function loadConfig() {
    if (!pool) { setMessage('Select a pool first.'); return; }
    try {
      const response = await fetch(`${API_URL}/pool-config?pool=${encodeURIComponent(pool)}`, { cache: 'no-store' });
      const config = await response.json() as Record<string, unknown> & { error?: string };
      if (!response.ok) throw new Error(config.error ?? `HTTP ${response.status}`);
      setConfigJson(JSON.stringify(describeConfig(config), null, 2));
      setMessage('Current pool config loaded. Edit the values, then build the transaction.');
    } catch (error) { setMessage(errorMessage(error)); }
  }

  return (
    <div className="ui-form" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
        Admin approval uses two of three keys. The multisig address is {admin.slice(0, 8)}….
        Sign with one key, use <strong>Switch account</strong> at the top of the page, then sign with a second key.
      </p>
      <Dialog>
        <DialogTrigger render={<Button variant="ghost" />}>How two-key approval works</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Two signatures are required</DialogTitle>
            <DialogDescription>
              The app never holds your keys. It builds one unsigned transaction, Varial signs it with the
              first admin key, then you switch accounts and sign the same transaction with a second key.
              Only after both signatures exist can the transaction be submitted.
            </DialogDescription>
          </DialogHeader>
          <DialogClose render={<Button variant="outline" />}>Got it</DialogClose>
        </DialogContent>
      </Dialog>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <div className="grid gap-1.5">
          <Label>Contract</Label>
          <Select value={target} onValueChange={(v) => { if (v === 'pool' || v === 'registry' || v === 'factory') setTarget(v); }}>
            <SelectTrigger><SelectValue>{target === 'pool' ? 'Pool' : target === 'registry' ? 'Registry' : 'Factory'}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="pool">Pool</SelectItem>
              <SelectItem value="registry">Registry</SelectItem>
              <SelectItem value="factory">Factory</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {target === 'pool' && (
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, alignSelf: 'center' }}>
            Pool context: {pool.slice(0, 8)}…
          </p>
        )}
        <div className="grid gap-1.5">
          <Label>Action</Label>
          <Select value={action} onValueChange={(v) => { if (v) setAction(v as ActionKey); }}>
            <SelectTrigger><SelectValue>{action === 'pause' ? 'Pause pool' : action === 'unpause' ? 'Unpause pool' : action === 'upgrade' ? 'Upgrade contract' : action === 'migrate' ? 'Migrate storage' : action === 'create_pool' ? 'Create pool for originator' : 'Edit pool parameters'}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="pause">Pause pool</SelectItem>
              <SelectItem value="unpause">Unpause pool</SelectItem>
              <SelectItem value="upgrade">Upgrade contract</SelectItem>
              <SelectItem value="migrate">Migrate storage</SelectItem>
              <SelectItem value="set_params">Edit pool parameters</SelectItem>
              <SelectItem value="create_pool">Create pool for originator</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {action === 'create_pool' && (
        <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
          <p className="m-0 text-xs text-muted-foreground">
            Creates a new pool through the factory with this originator in its contract config.
            Requires two admin signatures. Defaults come from the current pool.
          </p>
          <div className="grid gap-1.5">
            <Label>Pool id</Label>
            <Input value={poolId} onChange={(e) => setPoolId(e.target.value)} placeholder="vendorcredit-pool" />
          </div>
          <div className="grid gap-1.5">
            <Label>Originator wallet</Label>
            <Input value={poolOriginator} onChange={(e) => setPoolOriginator(e.target.value)} placeholder="G…" />
          </div>
          <div className="grid gap-1.5">
            <Label>Asset</Label>
            <Select value={poolAsset} onValueChange={(v) => { if (v) setPoolAsset(v); }}>
              <SelectTrigger aria-label="Pool asset"><SelectValue>{assetOptions.find((a) => a.address === poolAsset)?.label ?? 'Choose asset'}</SelectValue></SelectTrigger>
              <SelectContent>
                {assetOptions.map((a) => <SelectItem key={a.address} value={a.address}>{a.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {poolSalt && <p className="m-0 text-[11px] text-muted-foreground">Salt: <code>{poolSalt.slice(0, 16)}…</code></p>}
        </div>
      )}
      {action === 'upgrade' && (
        <div className="grid gap-1.5">
          <Label>New wasm hash</Label>
          <Input value={wasmHash} onChange={(e) => setWasmHash(e.target.value)} />
        </div>
      )}
      {action === 'migrate' && (
        <div className="grid gap-1.5">
          <Label>Target version</Label>
          <Input value={version} onChange={(e) => setVersion(e.target.value)} />
        </div>
      )}
      {action === 'set_params' && (
        <Advanced label="Edit pool parameters">
          <Button onClick={() => void loadConfig()}>Load current config</Button>
          <textarea
            value={configJson}
            onChange={(e) => setConfigJson(e.target.value)}
            rows={12}
            spellCheck={false}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 11, marginTop: 8 }}
          />
        </Advanced>
      )}
      <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: 0 }}>Use these steps in order.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button onClick={() => void build()}>Build transaction</Button>
        <Button disabled={!unsigned} onClick={() => void signFirst()}>Sign with first key</Button>
        <Button disabled={!sig1} onClick={() => void signSecond()}>Switch and sign with second key</Button>
        <Button disabled={!sig1 || !sig2} onClick={() => void finish()}>Combine and submit</Button>
      </div>
      <ActionResult
        message={message}
        tone={message.startsWith('Unable') || message.startsWith('Two signatures') ? 'error' : message.includes('submitted') ? 'success' : 'info'}
        hash={resultHash}
      />
    </div>
  );
}
