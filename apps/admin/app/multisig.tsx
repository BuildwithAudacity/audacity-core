'use client';

import { useState } from 'react';
import {
  ActionResult, Advanced, Button, buildUnsignedXdr, combineAndSubmit, Dialog, DialogClose,
  DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, errorMessage,
  Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useWallet, type TxArg,
} from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type ActionKey = 'pause' | 'unpause' | 'upgrade' | 'migrate' | 'set_params';
type Target = 'pool' | 'registry';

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
  admin,
}: {
  pool: string;
  registry: string;
  admin: string;
}) {
  const wallet = useWallet();
  const [action, setAction] = useState<ActionKey>('pause');
  const [target, setTarget] = useState<Target>('pool');
  const [wasmHash, setWasmHash] = useState('');
  const [version, setVersion] = useState('2');
  const [configJson, setConfigJson] = useState('{}');
  const [unsigned, setUnsigned] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [sig1, setSig1] = useState('');
  const [sig2, setSig2] = useState('');
  const [message, setMessage] = useState('');
  const [resultHash, setResultHash] = useState('');

  const contract = target === 'registry' ? registry : pool;

  function argsFor(): TxArg[] {
    switch (action) {
      case 'pause': return [{ type: 'bool', value: true }];
      case 'unpause': return [{ type: 'bool', value: false }];
      case 'upgrade': return [{ type: 'bytes32', value: wasmHash }];
      case 'migrate': return [{ type: 'u32', value: version }];
      case 'set_params': return [{ type: 'struct', value: JSON.parse(configJson) }];
    }
  }

  async function build() {
    if (!contract || !admin) { setMessage('Unable to build the transaction. No admin address or contract is configured.'); return; }
    try {
      setMessage('Building transaction…');
      const built = await buildUnsignedXdr({
        apiUrl: API_URL, source: admin, contract, method: action === 'set_params' ? 'set_params' : action, args: argsFor(),
      });
      setUnsigned(built.xdr);
      setPassphrase(built.networkPassphrase);
      setSig1(''); setSig2('');
      setMessage('Transaction ready. Sign it with the first admin key.');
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
          <Select value={target} onValueChange={(v) => { if (v === 'pool' || v === 'registry') setTarget(v); }}>
            <SelectTrigger><SelectValue>{target === 'pool' ? 'Pool' : 'Registry'}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="pool">Pool</SelectItem>
              <SelectItem value="registry">Registry</SelectItem>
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
            <SelectTrigger><SelectValue>{action === 'pause' ? 'Pause pool' : action === 'unpause' ? 'Unpause pool' : action === 'upgrade' ? 'Upgrade contract' : action === 'migrate' ? 'Migrate storage' : 'Edit pool parameters'}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="pause">Pause pool</SelectItem>
              <SelectItem value="unpause">Unpause pool</SelectItem>
              <SelectItem value="upgrade">Upgrade contract</SelectItem>
              <SelectItem value="migrate">Migrate storage</SelectItem>
              <SelectItem value="set_params">Edit pool parameters</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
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
