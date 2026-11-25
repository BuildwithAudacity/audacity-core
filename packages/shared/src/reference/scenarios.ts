// Deterministic scenarios used for demo validation. No network, no chain.

import { ReferencePool, type RegisterInput } from './model.ts';
import { ReferenceFactory } from './factory.ts';
import type { EpochSnapshot, Invoice, LedgerEvent, PoolConfig } from './types.ts';
import { localToPool, toHuman, toUnits } from './money.ts';

export interface CheckResult {
  label: string;
  ok: boolean;
  detail: string;
}

export interface ScenarioResult {
  key: string;
  title: string;
  description: string;
  steps: { label: string; note: string }[];
  snapshots: EpochSnapshot[];
  invoices: Invoice[];
  events: LedgerEvent[];
  checks: CheckResult[];
}

export function demoConfig(id = 'freight-pool-i', originator = 'SPV-AudaCity'): PoolConfig {
  return {
    id,
    asset: 'mockUSDT',
    originator,
    admin: 'MULTISIG-2OF3',
    ops: 'OPS-AudaCity',
    advanceRateBps: 8500n,
    discountRateBps: 1200n,
    seniorTargetRateBps: 1000n,
    servicingFeeBps: 100n,
    protocolFeeBps: 50n,
    cycleDays: 30,
    minTenorDays: 30,
    maxTenorDays: 90,
    minJuniorRatioBps: 1500n,
    lateAfterDays: 30,
    defaultAfterDays: 90,
    lateThresholdCount: 2,
    concentrationCapBps: 3500n,
    depositCapPerWallet: toUnits('2000000'),
    approvedShippers: ['SHIP-A', 'SHIP-B', 'SHIP-C'],
  };
}

function makeResult(key: string, title: string, description: string): ScenarioResult {
  return { key, title, description, steps: [], snapshots: [], invoices: [], events: [], checks: [] };
}

function step(r: ScenarioResult, label: string, note: string): void {
  r.steps.push({ label, note });
}

function check(r: ScenarioResult, pool: ReferencePool, label: string): void {
  try {
    pool.checkInvariants();
    r.checks.push({ label, ok: true, detail: 'all invariants hold' });
  } catch (e) {
    r.checks.push({ label, ok: false, detail: String(e) });
  }
}

function attempt(r: ScenarioResult, label: string, fn: () => unknown): unknown {
  try {
    const value = fn();
    step(r, label, value === undefined ? 'accepted' : String(value));
    return value;
  } catch (e) {
    step(r, label, `REJECTED: ${String(e)}`);
    return undefined;
  }
}

function invoiceInput(n: number, shipper: string, local: bigint, dueDay = 30): RegisterInput {
  return {
    originator: 'SPV-AudaCity',
    sellerRef: 'Trucki',
    shipperId: shipper,
    invoiceNumber: `TRK-${String(n).padStart(3, '0')}`,
    faceValueLocal: local,
    issueDay: 0,
    dueDay,
    docHash: `hash-${n}`,
  };
}

function seedLiquidity(pool: ReferencePool, senior: bigint, junior: bigint): void {
  pool.addWhitelist(['SPV-AudaCity', 'INV-1', 'INV-2']);
  pool.requestDeposit('SPV-AudaCity', 'junior', junior);
  pool.requestDeposit('INV-1', 'senior', senior);
  pool.closeEpoch();
}

// ---------- scenario 1: full cycle ----------

export function fullCycle(): ScenarioResult {
  const r = makeResult(
    'full-cycle',
    'Full cycle',
    'Two-pool-config style setup, 5 invoices across 3 shippers, one late, one default, recovery and withdrawal.',
  );
  const config = demoConfig();
  const pool = new ReferencePool(config);

  seedLiquidity(pool, toUnits('800000'), toUnits('200000'));
  step(r, 'Epoch 0 — liquidity settled', `senior ${toHuman(pool.seniorValue)} / junior ${toHuman(pool.snapshot().juniorValue)}`);
  r.snapshots.push(pool.snapshot());
  check(r, pool, 'after initial settlement');

  const shippers = ['SHIP-A', 'SHIP-B', 'SHIP-C', 'SHIP-A', 'SHIP-B'];
  const locals = [
    150000000n, 120000000n, 180000000n, 135000000n, 165000000n,
  ].map((v) => v);
  const ids: number[] = [];
  for (let i = 0; i < 5; i++) {
    const inv = pool.registerInvoice(invoiceInput(i + 1, shippers[i], locals[i]));
    pool.verifyInvoice(inv.id, 1500n, config.ops);
    ids.push(inv.id);
  }
  attempt(r, 'Duplicate registration', () => pool.registerInvoice(invoiceInput(1, shippers[0], locals[0])));
  const bad = pool.registerInvoice(invoiceInput(6, 'SHIP-UNKNOWN', 200000000n));
  attempt(r, 'Rule-breaking invoice funding (unapproved shipper)', () => pool.fundInvoice(bad.id, config.originator));
  pool.rejectInvoice(bad.id, config.ops);
  step(r, 'Rule-breaking invoice rejected', 'status = Rejected');

  for (const id of ids) pool.fundInvoice(id, config.originator);
  step(r, '5 invoices funded', `cash left ${toHuman(pool.cash)} USDT`);
  check(r, pool, 'after funding');

  pool.tick(30);
  r.snapshots.push(pool.closeEpoch());
  step(r, 'Epoch 1 closed (day 30)', `pool value ${toHuman(pool.snapshot().poolValue)}`);
  check(r, pool, 'after epoch 1');

  for (const id of ids.slice(0, 4)) {
    const inv = pool.invoices.get(id);
    if (!inv) throw new Error('missing invoice');
    pool.postRepayment(id, localToPool(inv.faceValueLocal, inv.fxRate), `bank-ref-${id}`);
  }
  step(r, '4 repayments posted at original FX', `cash ${toHuman(pool.cash)} USDT`);
  check(r, pool, 'after repayments');

  pool.tick(61);
  pool.runKeeper();
  step(r, 'Keeper at day 61', `invoice ${ids[4]} marked Late; new funding would be blocked`);
  const lateBlocked = pool.registerInvoice(invoiceInput(7, 'SHIP-C', 100000000n));
  pool.verifyInvoice(lateBlocked.id, 1500n, config.ops);
  attempt(r, 'Funding while late threshold reached', () => pool.fundInvoice(lateBlocked.id, config.originator));

  pool.tick(121);
  pool.runKeeper();
  step(r, 'Keeper at day 121', `invoice ${ids[4]} marked Defaulted, written down against junior`);
  check(r, pool, 'after default');

  const defaulted = pool.invoices.get(ids[4]);
  if (!defaulted) throw new Error('missing defaulted invoice');
  pool.postRecovery(ids[4], defaulted.advance / 2n, 'recovery-ref', true);
  step(r, 'Partial recovery posted', `${toHuman(defaulted.advance / 2n)} USDT back through the waterfall`);
  check(r, pool, 'after recovery');

  pool.tick(150);
  const req = pool.requestWithdraw('INV-1', 'senior', toUnits('100000'));
  r.snapshots.push(pool.closeEpoch());
  const settled = pool.requests.find((x) => x.id === req);
  step(r, 'Epoch 2 closed (day 150)', `withdrawal ${settled?.status}, senior price ${toHuman(pool.snapshot().seniorPrice)}`);
  check(r, pool, 'after epoch 2');

  r.invoices = Array.from(pool.invoices.values());
  r.events = pool.events;
  return r;
}

// ---------- scenario 2: FX shortfall ----------

export function fxShortfall(): ScenarioResult {
  const r = makeResult(
    'fx-shortfall',
    'FX shortfall',
    'Same invoice, two repayment FX rates. The worse rate must reduce the seller holdback before touching pool income or principal.',
  );
  const rates = [1500n, 1725n];
  for (const rate of rates) {
    const config = demoConfig(`fx-${rate}`);
    const pool = new ReferencePool(config);
    seedLiquidity(pool, toUnits('800000'), toUnits('200000'));
    const inv = pool.registerInvoice(invoiceInput(1, 'SHIP-A', 150000000n));
    inv.invoiceNumber = `FX-${rate}`;
    pool.verifyInvoice(inv.id, 1500n, config.ops);
    pool.fundInvoice(inv.id, config.originator);
    pool.tick(30);
    pool.postRepayment(inv.id, localToPool(inv.faceValueLocal, rate), `fx-${rate}`);
    const after = pool.invoices.get(inv.id);
    if (!after) throw new Error('missing invoice');
    step(
      r,
      `Repay at ${rate} NGN/USDT`,
      `principal ${toHuman(after.repaidPrincipal)}, income ${toHuman(after.repaidIncome)}, fees ${toHuman(after.servicingFeePaid + after.protocolFeePaid)}, holdback ${toHuman(after.holdbackPaid)}`,
    );
    r.snapshots.push(pool.snapshot());
    check(r, pool, `invariants at ${rate}`);
    if (after) r.invoices.push(after);
  }
  r.events = [];
  return r;
}

// ---------- scenario 3: guardrails ----------

export function guardrails(): ScenarioResult {
  const r = makeResult(
    'guardrails',
    'Guardrails',
    'Allowlist, duplicate, role, pause, concentration and minimum-junior-ratio rules.',
  );
  const config = demoConfig();
  const pool = new ReferencePool(config);
  pool.addWhitelist(['SPV-AudaCity', 'INV-1']);

  attempt(r, 'Non-whitelisted deposit', () => pool.requestDeposit('STANGER', 'senior', toUnits('1000')));
  pool.requestDeposit('INV-1', 'senior', toUnits('600000'));
  pool.requestDeposit('SPV-AudaCity', 'junior', toUnits('400000'));
  pool.closeEpoch();

  const first = pool.registerInvoice(invoiceInput(1, 'SHIP-A', 150000000n));
  pool.verifyInvoice(first.id, 1500n, config.ops);
  attempt(r, 'Duplicate invoice across any pool', () => pool.registerInvoice(invoiceInput(1, 'SHIP-A', 150000000n)));
  attempt(r, 'Ops trying to fund', () => pool.fundInvoice(first.id, config.ops));
  attempt(r, 'Unapproved shipper', () => {
    const bad = pool.registerInvoice(invoiceInput(2, 'SHIP-Z', 100000000n));
    pool.verifyInvoice(bad.id, 1500n, config.ops);
    return pool.fundInvoice(bad.id, config.originator);
  });
  attempt(r, 'Tenor above max at pool level', () => {
    const long = pool.registerInvoice(invoiceInput(3, 'SHIP-A', 100000000n, 120));
    pool.verifyInvoice(long.id, 1500n, config.ops);
    return pool.fundInvoice(long.id, config.originator);
  });

  pool.fundInvoice(first.id, config.originator);
  pool.setPaused(true);
  attempt(r, 'Deposit while paused', () => pool.requestDeposit('INV-1', 'senior', toUnits('1000')));
  attempt(r, 'Funding while paused', () => pool.fundInvoice(first.id, config.originator));
  pool.postRepayment(first.id, localToPool(first.faceValueLocal, 1500n), 'paid-while-paused');
  step(r, 'Repayment during pause', `accepted, cash ${toHuman(pool.cash)}`);
  attempt(r, 'Withdrawal while paused', () => pool.requestWithdraw('INV-1', 'senior', toUnits('1000')));
  step(r, 'Withdrawal during pause', 'accepted (free cash never blocked)');
  pool.setPaused(false);
  check(r, pool, 'after guardrail run');

  // A pool with junior below the configured minimum must not fund anything.
  const thin = new ReferencePool(demoConfig('thin-junior'));
  thin.addWhitelist(['SPV-AudaCity', 'INV-1']);
  thin.requestDeposit('INV-1', 'senior', toUnits('950000'));
  thin.requestDeposit('SPV-AudaCity', 'junior', toUnits('50000'));
  thin.closeEpoch();
  const thinInv = thin.registerInvoice(invoiceInput(1, 'SHIP-A', 150000000n));
  thin.verifyInvoice(thinInv.id, 1500n, config.ops);
  attempt(r, 'Funding with junior below 15% minimum', () => thin.fundInvoice(thinInv.id, config.originator));
  check(r, thin, 'thin junior pool still consistent');

  r.events = pool.events;
  return r;
}

// ---------- scenario 4: stress / randomized invariants ----------

export function stress(): ScenarioResult {
  const r = makeResult(
    'stress',
    'Invariant stress run',
    'A deterministic sequence of fundings, repayments, epochs and withdrawals with invariants checked after every step.',
  );
  const config = demoConfig();
  const pool = new ReferencePool(config);
  seedLiquidity(pool, toUnits('700000'), toUnits('300000'));

  let seed = 42;
  const rand = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed;
  };

  const ids: number[] = [];
  for (let i = 0; i < 6; i++) {
    const inv = pool.registerInvoice(invoiceInput(i + 1, ['SHIP-A', 'SHIP-B', 'SHIP-C'][i % 3], BigInt(90000000 + i * 10000000)));
    pool.verifyInvoice(inv.id, 1500n, config.ops);
    ids.push(inv.id);
  }

  for (let round = 0; round < 8; round++) {
    pool.tick(round * 15);
    const id = ids[round % ids.length];
    const inv = pool.invoices.get(id);
    if (!inv) throw new Error('missing invoice');
    if (inv.status === 'Verified') {
      attempt(r, `Round ${round}: fund invoice ${id}`, () => pool.fundInvoice(id, config.originator));
    } else if (inv.status === 'Funded' || inv.status === 'Late') {
      const partial = localToPool(inv.faceValueLocal, 1500n) / BigInt(2 + (rand() % 3));
      pool.postRepayment(id, partial, `stress-${round}`);
      step(r, `Round ${round}: partial repayment invoice ${id}`, `${toHuman(partial)} USDT`);
    }
    if (round % 3 === 0) {
      r.snapshots.push(pool.closeEpoch());
      step(r, `Round ${round}: epoch close`, `pool value ${toHuman(pool.snapshot().poolValue)}`);
    }
    if (round === 5) {
      pool.requestWithdraw('INV-1', 'senior', toUnits('50000'));
      step(r, 'Round 5: withdrawal requested', 'rolls over if free cash is short');
    }
    check(r, pool, `round ${round}`);
  }

  r.events = pool.events;
  return r;
}

// ---------- scenario 5: multi-pool architecture ----------

export function multiPool(): ScenarioResult {
  const r = makeResult(
    'multi-pool',
    'Multi-pool',
    'Factory creates two pools in two assets with a shared registry: global duplicate detection, originator isolation and per-pool config.',
  );
  const admin = 'MULTISIG-2OF3';
  const factory = new ReferenceFactory(admin, []);
  factory.addAsset('mockUSDT', admin);
  factory.addAsset('mockUSDT-2', admin);
  step(r, 'Admin supports two assets', 'mockUSDT, mockUSDT-2');

  attempt(r, 'Non-admin creating a pool', () => factory.createPool(demoConfig('bad-actor'), 'STRANGER'));
  attempt(r, 'Creating a pool with an unsupported asset', () =>
    factory.createPool({ ...demoConfig('bad-asset'), asset: 'EURC' }, admin),
  );

  const configA = demoConfig('freight-pool-i');
  const configB = { ...demoConfig('freight-pool-ii', 'SPV-Vendorcredit'), asset: 'mockUSDT-2', advanceRateBps: 8000n, cycleDays: 45 };
  const poolA = factory.createPool(configA, admin);
  const poolB = factory.createPool(configB, admin);
  step(r, 'Two pools created', `pool A: ${configA.asset} / ${configA.originator}; pool B: ${configB.asset} / ${configB.originator}`);
  check(r, poolA, 'pool A after creation');
  check(r, poolB, 'pool B after creation');

  factory.removeAsset('mockUSDT-2', admin);
  step(r, 'Asset removed from supported list', 'existing pool B keeps running');
  attempt(r, 'New pool with a removed asset', () =>
    factory.createPool({ ...demoConfig('blocked', 'SPV-X'), asset: 'mockUSDT-2' }, admin),
  );

  const pairs: [ReferencePool, PoolConfig, string][] = [[poolA, configA, 'A'], [poolB, configB, 'B']];
  for (const [pool, cfg, label] of pairs) {
    pool.addWhitelist([cfg.originator, 'INV-1']);
    pool.requestDeposit(cfg.originator, 'junior', toUnits('200000'));
    pool.requestDeposit('INV-1', 'senior', toUnits('800000'));
    const snapshot = pool.closeEpoch();
    r.snapshots.push(snapshot);
    step(r, `Pool ${label} epoch 0 settled`, `pool value ${toHuman(snapshot.poolValue)}, advance rate ${cfg.advanceRateBps / 100n}%`);
  }

  const input = invoiceInput(1, 'SHIP-A', 150000000n);
  const invA = poolA.registerInvoice({ ...input, originator: configA.originator });
  attempt(r, 'Same invoice key registered in pool B', () =>
    poolB.registerInvoice({ ...input, originator: configB.originator }),
  );
  const invB = poolB.registerInvoice({ ...invoiceInput(2, 'SHIP-A', 120000000n), originator: configB.originator });
  poolA.verifyInvoice(invA.id, 1500n, configA.ops);
  poolB.verifyInvoice(invB.id, 1500n, configB.ops);

  attempt(r, 'Pool B trying to fund pool A invoice', () => poolB.fundInvoice(invA.id, configB.originator));
  attempt(r, 'Pool A trying to fund pool B invoice', () => poolA.fundInvoice(invB.id, configA.originator));

  poolA.fundInvoice(invA.id, configA.originator);
  poolB.fundInvoice(invB.id, configB.originator);
  step(r, 'Each originator funded only its own invoice', `A: ${toHuman(invA.advance)}, B: ${toHuman(invB.advance)}`);
  check(r, poolA, 'pool A after funding');
  check(r, poolB, 'pool B after funding');

  const statsA = factory.registry.stats(configA.originator);
  step(r, 'Track record scoped by originator', `A funded ${statsA.funded}, amount ${toHuman(statsA.fundedAmount)}`);

  r.invoices = [invA, invB];
  r.events = [...factory.events, ...factory.registry.events, ...poolA.events, ...poolB.events];
  return r;
}

export function allScenarios(): ScenarioResult[] {
  return [fullCycle(), fxShortfall(), guardrails(), stress(), multiPool()];
}
