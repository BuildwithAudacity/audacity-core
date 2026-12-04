'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconAlertCircle,
  IconArrowRight,
  IconCheck,
  IconCheckCircle,
  buildUnsignedXdr,
  combineAndSubmit,
  errorMessage,
  explorerTxUrl,
  getReceivablesApiUrl,
  shortAddr,
  useWallet,
  type TxArg,
} from '@audacity/ui';
import { AdminShell } from './admin-shell.tsx';
import { useAdmin } from './admin-context.tsx';

type KeyAction = 'pause' | 'unpause' | 'set_params' | 'create_pool' | 'upgrade' | 'migrate';
type TargetContract = 'pool' | 'registry' | 'factory';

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

function describeConfig(cfg: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(cfg)) {
    if (Array.isArray(value)) result[key] = { type: 'string[]', value };
    else if (ADDRESS_FIELDS.has(key)) result[key] = { type: 'address', value: String(value) };
    else if (BPS_FIELDS.has(key) || (typeof value === 'string' && /^\d{5,}$/.test(value))) {
      result[key] = { type: 'i128', value: String(value) };
    } else if (U32_FIELDS.has(key) || typeof value === 'number') {
      result[key] = { type: 'u32', value: String(value) };
    } else {
      result[key] = { type: 'string', value: String(value) };
    }
  }
  return result;
}

export function AdmKeysView() {
  const wallet = useWallet();
  const { config, pools, selectedPool, selectedPoolAddress, setSelectedPoolAddress, refresh } = useAdmin();

  const [action, setAction] = useState<KeyAction>('pause');
  const [target, setTarget] = useState<TargetContract>('pool');
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [unsignedXdr, setUnsignedXdr] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [sig1, setSig1] = useState('');
  const [sig2, setSig2] = useState('');
  const [busy, setBusy] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [txErr, setTxErr] = useState('');

  // set_params state
  const [configJson, setConfigJson] = useState('');
  const [loadingCfg, setLoadingCfg] = useState(false);

  // create_pool state
  const [newPoolId, setNewPoolId] = useState('');
  const [newPoolOriginator, setNewPoolOriginator] = useState('');
  const [newPoolAsset, setNewPoolAsset] = useState('');
  const [newPoolSalt, setNewPoolSalt] = useState('');

  // upgrade / migrate state
  const [wasmHash, setWasmHash] = useState('');
  const [targetVersion, setTargetVersion] = useState('2');

  // Originator pool assignments state
  const [assignments, setAssignments] = useState<Array<{ pool: string; originator: string }>>([]);
  const [assignOriginator, setAssignOriginator] = useState('');
  const [assignPool, setAssignPool] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignErr, setAssignErr] = useState('');
  const [assignMsg, setAssignMsg] = useState('');

  const assetOptions = [
    config?.poolAsset ? { address: config.poolAsset, label: 'USDT (primary pool asset)' } : null,
    config?.secondTestAsset ? { address: config.secondTestAsset, label: 'Second test asset (TESTUSD)' } : null,
  ].filter(Boolean) as Array<{ address: string; label: string }>;

  useEffect(() => {
    if (!newPoolAsset && assetOptions.length > 0) {
      setNewPoolAsset(assetOptions[0].address);
    }
  }, [newPoolAsset, assetOptions]);

  useEffect(() => {
    if (!assignPool && selectedPoolAddress) {
      setAssignPool(selectedPoolAddress);
    }
  }, [assignPool, selectedPoolAddress]);

  const loadAssignments = useCallback(async () => {
    try {
      const res = await fetch(`${getReceivablesApiUrl()}/originator-pools`, { cache: 'no-store' });
      if (res.ok) {
        setAssignments(await res.json() as Array<{ pool: string; originator: string }>);
      }
    } catch {
      // Older deployments without pool_originators table cleanly show empty
    }
  }, []);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const loadPoolConfigForEdit = useCallback(async (poolAddr: string) => {
    if (!poolAddr) return;
    setLoadingCfg(true);
    try {
      const res = await fetch(`${getReceivablesApiUrl()}/pool-config?pool=${encodeURIComponent(poolAddr)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const live = await res.json() as Record<string, unknown>;
      setConfigJson(JSON.stringify(describeConfig(live), null, 2));
    } catch (e) {
      setTxErr(`Could not load pool config: ${errorMessage(e)}`);
    } finally {
      setLoadingCfg(false);
    }
  }, []);

  useEffect(() => {
    if (action === 'set_params' && selectedPoolAddress && !configJson) {
      void loadPoolConfigForEdit(selectedPoolAddress);
    }
  }, [action, selectedPoolAddress, configJson, loadPoolConfigForEdit]);

  const actionMeta: Record<KeyAction, { label: string; warn: string; method: string }> = {
    pause: {
      label: `Pause ${selectedPool?.name ?? 'pool'}`,
      warn: 'Pausing stops all new investments, cash-outs and advances in this pool until it’s resumed with two keys.',
      method: 'pause',
    },
    unpause: {
      label: `Resume ${selectedPool?.name ?? 'pool'}`,
      warn: 'Resuming re-opens investments and invoice advances in this pool immediately once signed by two keys.',
      method: 'pause',
    },
    set_params: {
      label: `Update fees and parameters on ${selectedPool?.name ?? 'pool'}`,
      warn: 'Changing pool fees, advance rates, or risk caps takes effect onchain immediately after two signatures.',
      method: 'set_params',
    },
    create_pool: {
      label: `Deploy new pool${newPoolId ? ` (${newPoolId})` : ''} via factory`,
      warn: 'Creates a new pool contract with this originator in its config. Assign it below once confirmed.',
      method: 'create_pool',
    },
    upgrade: {
      label: `Upgrade ${target} contract WASM`,
      warn: 'Replaces the onchain contract WASM hash immediately after two admin signatures.',
      method: 'upgrade',
    },
    migrate: {
      label: `Migrate ${target} storage to v${targetVersion}`,
      warn: 'Runs the contract storage migration step for the selected target version.',
      method: 'migrate',
    },
  };

  const curMeta = actionMeta[action];

  function resetFlow(nextAction?: KeyAction) {
    if (nextAction) {
      setAction(nextAction);
      if (nextAction === 'create_pool') setTarget('factory');
      else if (nextAction === 'pause' || nextAction === 'unpause' || nextAction === 'set_params') setTarget('pool');
    }
    setStep(0);
    setUnsignedXdr('');
    setSig1('');
    setSig2('');
    setTxHash('');
    setTxErr('');
  }

  async function buildArgs(): Promise<{ contract: string; method: string; args: TxArg[] }> {
    const apiUrl = getReceivablesApiUrl();
    if (action === 'pause') {
      if (!selectedPool) throw new Error('Select a pool first.');
      return { contract: selectedPool.address, method: 'pause', args: [{ type: 'bool', value: true }] };
    }
    if (action === 'unpause') {
      if (!selectedPool) throw new Error('Select a pool first.');
      return { contract: selectedPool.address, method: 'pause', args: [{ type: 'bool', value: false }] };
    }
    if (action === 'set_params') {
      if (!selectedPool) throw new Error('Select a pool first.');
      if (!configJson.trim()) throw new Error('Load the current pool config first.');
      const parsed = JSON.parse(configJson) as Record<string, unknown>;
      return {
        contract: selectedPool.address,
        method: 'set_params',
        args: [{ type: 'struct', value: parsed }],
      };
    }
    if (action === 'create_pool') {
      if (!config?.factory) throw new Error('Factory address is not configured.');
      if (!newPoolId.trim() || !/^G[A-Z2-7]{55}$/.test(newPoolOriginator.trim())) {
        throw new Error('Enter a pool ID and a valid Stellar originator wallet (G…).');
      }
      const liveRes = selectedPool
        ? await fetch(`${apiUrl}/pool-config?pool=${encodeURIComponent(selectedPool.address)}`, { cache: 'no-store' })
        : null;
      const live = (liveRes && liveRes.ok ? await liveRes.json() : {}) as Record<string, unknown>;
      const num = (v: unknown, fb: string) => String(v ?? fb);
      const poolConfig: Record<string, unknown> = {
        id: newPoolId.trim(),
        asset: newPoolAsset || config.poolAsset || '',
        originator: newPoolOriginator.trim(),
        admin: config.admin || '',
        ops: config.ops || '',
        keeper: config.keeper || config.ops || '',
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
        payout_address: live.payout_address || newPoolOriginator.trim(),
        servicer_address: live.servicer_address || config.ops || '',
        protocol_address: live.protocol_address || config.admin || '',
      };
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(32)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      setNewPoolSalt(salt);
      return {
        contract: config.factory,
        method: 'create_pool',
        args: [
          { type: 'struct', value: describeConfig(poolConfig) },
          { type: 'bytes32', value: salt },
        ],
      };
    }

    const dest = target === 'registry'
      ? (config?.registry ?? '')
      : target === 'factory'
        ? (config?.factory ?? '')
        : (selectedPool?.address ?? '');
    if (!dest) throw new Error(`Target ${target} address is not configured.`);

    if (action === 'upgrade') {
      if (!/^[0-9a-fA-F]{64}$/.test(wasmHash.trim())) {
        throw new Error('Enter a valid 64-character hex WASM hash.');
      }
      return { contract: dest, method: 'upgrade', args: [{ type: 'bytes32', value: wasmHash.trim() }] };
    }
    return { contract: dest, method: 'migrate', args: [{ type: 'u32', value: targetVersion.trim() || '2' }] };
  }

  async function handleNext() {
    setTxErr('');
    if (!config?.admin) {
      setTxErr('Admin multisig address is not configured.');
      return;
    }

    setBusy(true);
    try {
      const apiUrl = getReceivablesApiUrl();
      if (step === 0) {
        const { contract, method, args } = await buildArgs();
        const built = await buildUnsignedXdr({
          apiUrl,
          source: config.admin,
          contract,
          method,
          args,
        });
        setUnsignedXdr(built.xdr);
        setPassphrase(built.networkPassphrase);
        setStep(1);
      } else if (step === 1) {
        if (!wallet.address) await wallet.connect();
        const signed = await wallet.sign(unsignedXdr, passphrase);
        setSig1(signed);
        setStep(2);
      } else if (step === 2) {
        await wallet.switchAccount();
        const signed = await wallet.sign(unsignedXdr, passphrase);
        setSig2(signed);
        setStep(3);
      } else if (step === 3) {
        const res = await combineAndSubmit(apiUrl, [sig1, sig2]);
        setTxHash(res.hash ?? '');
        setStep(4);
        refresh();
      }
    } catch (e) {
      setTxErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignPool() {
    if (!assignPool || !/^G[A-Z2-7]{55}$/.test(assignOriginator.trim())) {
      setAssignErr('Select a pool and enter a valid Stellar originator wallet (G…).');
      return;
    }
    setAssignBusy(true);
    setAssignErr('');
    setAssignMsg('');
    try {
      const res = await fetch(`${getReceivablesApiUrl()}/originator-pools`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pool: assignPool, originator: assignOriginator.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `Assignment failed (${res.status})`);
      }
      setAssignOriginator('');
      setAssignMsg('Pool assignment saved.');
      await loadAssignments();
      refresh();
    } catch (e) {
      setAssignErr(errorMessage(e));
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleRemoveAssignment(poolAddr: string) {
    setAssignErr('');
    setAssignMsg('');
    try {
      const res = await fetch(`${getReceivablesApiUrl()}/originator-pools`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pool: poolAddr }),
      });
      if (!res.ok) throw new Error(`Remove failed (${res.status})`);
      await loadAssignments();
      refresh();
    } catch (e) {
      setAssignErr(errorMessage(e));
    }
  }

  const stepsList = [
    ['Prepare the action', curMeta.label],
    ['Sign with the first key', 'Ops key 1 (you)'],
    ['Switch account and sign with the second key', 'Ops key 2 or 3'],
    ['Send to the network', 'Takes effect straight away'],
  ];
  const btnLabels = ['Prepare', 'Sign with first key', 'Switch and sign', 'Send'];
  const poolNameByAddr = new Map(pools.map((p) => [p.address, p.name]));

  return (
    <AdminShell active="keys" maxWidth={960}>
      <div style={{ display: 'grid', gap: 6, maxWidth: 720 }}>
        <h1 className="au-h1">Two-key actions</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          Big changes to a pool need two of the team’s three keys, so no one person can act alone.
        </p>
      </div>

      <div className="au-card" style={{ display: 'grid', gap: 24 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <label className="au-field">
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Pool</span>
            <span className="au-input">
              <select
                value={selectedPoolAddress}
                onChange={(e) => { setSelectedPoolAddress(e.target.value); setConfigJson(''); resetFlow(); }}
                style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent' }}
              >
                {pools.map((p) => (
                  <option key={p.address} value={p.address}>{p.name}</option>
                ))}
              </select>
            </span>
          </label>

          <label className="au-field">
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Action</span>
            <span className="au-input">
              <select
                value={action}
                onChange={(e) => resetFlow(e.target.value as KeyAction)}
                style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent' }}
              >
                <option value="pause">Pause the pool</option>
                <option value="unpause">Resume the pool</option>
                <option value="set_params">Change fees &amp; parameters</option>
                <option value="create_pool">Create pool for originator</option>
                <option value="upgrade">Upgrade contract</option>
                <option value="migrate">Migrate storage</option>
              </select>
            </span>
          </label>

          {(action === 'upgrade' || action === 'migrate') && (
            <label className="au-field">
              <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Contract target</span>
              <span className="au-input">
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value as TargetContract)}
                  style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent' }}
                >
                  <option value="pool">Pool</option>
                  <option value="registry">Invoice registry</option>
                  <option value="factory">Pool factory</option>
                </select>
              </span>
            </label>
          )}
        </div>

        {/* Extra inputs for set_params / create_pool / upgrade / migrate */}
        {action === 'set_params' && (
          <div className="au-card quiet" style={{ display: 'grid', gap: 12, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>
                Pool parameters JSON (typed Soroban descriptors)
              </span>
              <button
                type="button"
                className="au-btn secondary sm"
                disabled={loadingCfg}
                onClick={() => void loadPoolConfigForEdit(selectedPoolAddress)}
              >
                {loadingCfg ? 'Loading…' : 'Reload live config'}
              </button>
            </div>
            <textarea
              value={configJson}
              onChange={(e) => setConfigJson(e.target.value)}
              rows={10}
              spellCheck={false}
              style={{
                width: '100%',
                fontFamily: 'var(--font-data), monospace',
                fontSize: 12,
                lineHeight: '18px',
                padding: 12,
                border: '1px solid var(--line-strong)',
                borderRadius: 4,
                background: 'var(--surface-0)',
                color: 'var(--ink)',
              }}
            />
          </div>
        )}

        {action === 'create_pool' && (
          <div className="au-card quiet" style={{ display: 'grid', gap: 16, padding: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Pool ID</span>
                <span className="au-input">
                  <input value={newPoolId} onChange={(e) => setNewPoolId(e.target.value)} placeholder="freight-pool-iii" />
                </span>
              </label>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Originator wallet</span>
                <span className="au-input">
                  <input className="data" value={newPoolOriginator} onChange={(e) => setNewPoolOriginator(e.target.value)} placeholder="G…" />
                </span>
              </label>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Pool asset</span>
                <span className="au-input">
                  <select
                    value={newPoolAsset}
                    onChange={(e) => setNewPoolAsset(e.target.value)}
                    style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent' }}
                  >
                    {assetOptions.map((a) => (
                      <option key={a.address} value={a.address}>{a.label}</option>
                    ))}
                  </select>
                </span>
              </label>
            </div>
            {newPoolSalt && (
              <span className="data" style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                Generated salt: {newPoolSalt.slice(0, 20)}…
              </span>
            )}
          </div>
        )}

        {action === 'upgrade' && (
          <label className="au-field">
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>New WASM hash (64-char hex)</span>
            <span className="au-input">
              <input className="data" value={wasmHash} onChange={(e) => setWasmHash(e.target.value)} placeholder="0000…" />
            </span>
          </label>
        )}

        {action === 'migrate' && (
          <label className="au-field" style={{ maxWidth: 240 }}>
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Target version</span>
            <span className="au-input">
              <input className="data" inputMode="numeric" value={targetVersion} onChange={(e) => setTargetVersion(e.target.value)} />
            </span>
          </label>
        )}

        <div className="au-banner warning">
          <IconAlertCircle />
          <span>
            <b>{curMeta.warn}</b>
          </span>
        </div>

        <div className="au-tx">
          {stepsList.map(([title, desc], i) => {
            const cls = step > i ? 'done' : step === i ? 'now' : '';
            return (
              <div key={title} className={`row ${cls}`}>
                <span className="dot">
                  <IconCheck />
                </span>
                <div>
                  <div className="t">{title}</div>
                  <div className="d">{desc}</div>
                </div>
              </div>
            );
          })}
        </div>

        {txErr && (
          <div className="au-banner negative">
            <span>{txErr}</span>
          </div>
        )}

        {step < 4 ? (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`au-btn ${step === 3 ? 'brand' : 'primary'}`}
              style={{ justifySelf: 'start' }}
              disabled={busy}
              onClick={() => void handleNext()}
            >
              {busy ? 'Working…' : btnLabels[Math.min(step, 3)]}{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </button>
            {step > 0 && (
              <button type="button" className="au-btn ghost sm" onClick={() => resetFlow()}>
                Start over
              </button>
            )}
          </div>
        ) : (
          <div className="au-banner positive">
            <IconCheckCircle />
            <span>
              {curMeta.label} completed with two signatures.{' '}
              {txHash && (
                <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer">
                  View on Stellar Expert
                </a>
              )}
            </span>
          </div>
        )}
      </div>

      <div className="au-card quiet" style={{ display: 'grid', gap: 4 }}>
        <h2 className="au-h2" style={{ marginBottom: 8 }}>Key holders</h2>
        <div className="au-kv">
          <span>Admin multisig · {shortAddr(config?.admin)}</span>
          <span>2-of-3 threshold</span>
        </div>
        <div className="au-kv">
          <span>Ops key · {shortAddr(config?.ops)}</span>
          <span>Operations</span>
        </div>
        <div className="au-kv" style={{ borderBottom: 0 }}>
          <span>Keeper key · {shortAddr(config?.keeper || config?.ops)}</span>
          <span>Monitoring</span>
        </div>
      </div>

      {/* Originator pool assignments */}
      <div className="au-card" style={{ display: 'grid', gap: 20 }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <h2 className="au-h2">Originator pool assignments</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>
            Each pool belongs to one originator. The Partner app scopes pool selection to these assignments after wallet connect.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, alignItems: 'end' }}>
          <label className="au-field">
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Originator wallet</span>
            <span className="au-input">
              <input
                className="data"
                value={assignOriginator}
                onChange={(e) => setAssignOriginator(e.target.value)}
                placeholder="G…"
              />
            </span>
          </label>
          <label className="au-field">
            <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Pool</span>
            <span className="au-input">
              <select
                value={assignPool}
                onChange={(e) => setAssignPool(e.target.value)}
                style={{ border: 0, outline: 0, flex: 1, font: '400 14px/20px var(--font-sans)', background: 'transparent' }}
              >
                {pools.map((p) => (
                  <option key={p.address} value={p.address}>{p.name}</option>
                ))}
              </select>
            </span>
          </label>
          <div>
            <button
              type="button"
              className="au-btn primary"
              disabled={!assignOriginator.trim() || !assignPool || assignBusy}
              onClick={() => void handleAssignPool()}
            >
              {assignBusy ? 'Saving…' : 'Assign pool'}
            </button>
          </div>
        </div>

        {assignErr && (
          <div className="au-banner negative">
            <span>{assignErr}</span>
          </div>
        )}
        {assignMsg && (
          <div className="au-banner positive">
            <span>{assignMsg}</span>
          </div>
        )}

        <div className="au-scroll">
          <table className="au-table" style={{ minWidth: 520 }}>
            <thead>
              <tr>
                <th>Originator</th>
                <th>Pool</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {assignments.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '20px 12px' }}>
                    No explicit originator assignments saved yet.
                  </td>
                </tr>
              ) : (
                assignments.map((a) => (
                  <tr key={a.pool}>
                    <td className="data" title={a.originator}>{shortAddr(a.originator)}</td>
                    <td className="key">{poolNameByAddr.get(a.pool) ?? shortAddr(a.pool)}</td>
                    <td className="r">
                      <button
                        type="button"
                        className="au-btn ghost sm"
                        onClick={() => void handleRemoveAssignment(a.pool)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
