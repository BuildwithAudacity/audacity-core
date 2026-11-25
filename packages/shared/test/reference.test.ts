import test from 'node:test';
import assert from 'node:assert/strict';
import { ReferencePool } from '../src/reference/model.ts';
import { ReferenceFactory } from '../src/reference/factory.ts';
import { demoConfig, fullCycle, fxShortfall, guardrails, stress, multiPool } from '../src/reference/scenarios.ts';
import { bpsDown, bpsUp, localToPool, toHuman, toUnits } from '../src/reference/money.ts';

const OPS = 'OPS-AudaCity';
const ORIGINATOR = 'SPV-AudaCity';

function seeded(senior = '800000', junior = '200000'): ReferencePool {
  const pool = new ReferencePool(demoConfig());
  pool.addWhitelist([ORIGINATOR, 'INV-1']);
  pool.requestDeposit(ORIGINATOR, 'junior', toUnits(junior));
  pool.requestDeposit('INV-1', 'senior', toUnits(senior));
  pool.closeEpoch();
  return pool;
}

function oneInvoice(pool: ReferencePool, local = 150000000n, fx = 1500n): number {
  const inv = pool.registerInvoice({
    originator: ORIGINATOR,
    sellerRef: 'Trucki',
    shipperId: 'SHIP-A',
    invoiceNumber: 'TRK-001',
    faceValueLocal: local,
    issueDay: 0,
    dueDay: 30,
    docHash: 'hash-1',
  });
  pool.verifyInvoice(inv.id, fx, OPS);
  return inv.id;
}

test('money helpers use integer units and pool-favour rounding', () => {
  assert.equal(toUnits('1.5'), 15000000n);
  assert.equal(toHuman(15000000n), '1.5');
  assert.equal(bpsDown(10000000n, 8500n), 8500000n);
  assert.equal(bpsUp(1n, 5000n), 1n);
  assert.equal(localToPool(150000000n, 1500n), 1000000000000n);
});

test('waterfall order: principal, income, fees, then holdback', () => {
  const pool = seeded();
  const id = oneInvoice(pool);
  pool.fundInvoice(id, ORIGINATOR);
  pool.tick(30);
  pool.postRepayment(id, localToPool(150000000n, 1500n), 'ref');
  const inv = pool.invoices.get(id)!;
  assert.equal(inv.repaidPrincipal, inv.advance);
  assert.equal(inv.repaidIncome, inv.discountAccrued);
  assert.ok(inv.servicingFeePaid > 0n);
  assert.ok(inv.protocolFeePaid > 0n);
  assert.ok(inv.holdbackPaid > 0n);
  assert.equal(inv.status, 'Repaid');
  pool.checkInvariants();
});

test('a worse FX rate reduces holdback before pool income or principal', () => {
  const good = fxShortfall();
  const [first, second] = good.snapshots;
  assert.ok(first && second);
  const rows = good.steps.filter((s) => s.label.startsWith('Repay at'));
  assert.equal(rows.length, 2);
  assert.match(rows[0].note, /holdback [1-9]/);
  assert.match(rows[1].note, /holdback 0/);
  assert.match(rows[1].note, /income [1-9]/);
  for (const c of good.checks) assert.equal(c.ok, true, c.detail);
});

test('duplicate invoices are rejected across any pool', () => {
  const pool = seeded();
  oneInvoice(pool);
  assert.throws(
    () => oneInvoice(pool),
    /duplicate invoice/,
  );
});

test('pause blocks funding and deposits but not repayments or withdrawals', () => {
  const r = guardrails();
  const steps = Object.fromEntries(r.steps.map((s) => [s.label, s.note]));
  assert.match(steps['Deposit while paused'], /REJECTED/);
  assert.match(steps['Funding while paused'], /REJECTED/);
  assert.doesNotMatch(steps['Repayment during pause'], /REJECTED/);
  assert.doesNotMatch(steps['Withdrawal during pause'], /REJECTED/);
  for (const c of r.checks) assert.equal(c.ok, true, c.detail);
});

test('funding is blocked when junior is below the configured minimum', () => {
  const thin = new ReferencePool(demoConfig('thin'));
  thin.addWhitelist(['INV-1', ORIGINATOR]);
  thin.requestDeposit('INV-1', 'senior', toUnits('950000'));
  thin.requestDeposit(ORIGINATOR, 'junior', toUnits('50000'));
  thin.closeEpoch();
  const id = oneInvoice(thin);
  assert.throws(() => thin.fundInvoice(id, ORIGINATOR), /junior below minimum ratio/);
  thin.checkInvariants();
});

test('a default writes down junior first and a recovery re-enters the waterfall', () => {
  const pool = seeded();
  const id = oneInvoice(pool);
  pool.fundInvoice(id, ORIGINATOR);
  const before = pool.snapshot();
  pool.tick(121);
  pool.runKeeper();
  const inv = pool.invoices.get(id)!;
  assert.equal(inv.status, 'Defaulted');
  assert.ok(inv.writeDown > 0n);
  const after = pool.snapshot();
  assert.ok(after.poolValue < before.poolValue);
  assert.ok(after.juniorValue < before.juniorValue);
  assert.equal(after.seniorValue <= after.poolValue, true);
  pool.postRepayment(id, inv.advance / 2n, 'recovery', true);
  assert.equal(pool.invoices.get(id)!.status, 'Defaulted');
  pool.checkInvariants();
});

test('a withdrawal that exceeds free cash rolls over to the next epoch', () => {
  const pool = seeded();
  for (let n = 1; n <= 3; n++) {
    const inv = pool.registerInvoice({
      originator: ORIGINATOR,
      sellerRef: 'Trucki',
      shipperId: 'SHIP-A',
      invoiceNumber: `TRK-${n}`,
      faceValueLocal: 150000000n,
      issueDay: 0,
      dueDay: 30,
      docHash: `hash-${n}`,
    });
    pool.verifyInvoice(inv.id, 1500n, OPS);
    pool.fundInvoice(inv.id, ORIGINATOR);
  }
  const req = pool.requestWithdraw('INV-1', 'senior', toUnits('800000'));
  pool.closeEpoch();
  const settled = pool.requests.find((r) => r.id === req)!;
  assert.equal(settled.status, 'partial');
  assert.ok(settled.filled < settled.amount);
  pool.checkInvariants();
});

test('factory creates isolated pools with a shared global registry', () => {
  const admin = 'MULTISIG-2OF3';
  const factory = new ReferenceFactory(admin, ['mockUSDT', 'mockUSDT-2']);
  const configA = demoConfig('pool-a');
  const configB = { ...demoConfig('pool-b', 'SPV-Vendorcredit'), asset: 'mockUSDT-2' };
  const a = factory.createPool(configA, admin);
  const b = factory.createPool(configB, admin);

  assert.equal(factory.listPools().length, 2);
  assert.equal(a.registry, b.registry);
  assert.throws(() => factory.createPool(demoConfig('pool-c', 'SPV-X'), 'STRANGER'), /only admin/);
  assert.throws(() => factory.createPool({ ...demoConfig('pool-d'), asset: 'EURC' }, admin), /not supported/);

  const input = {
    originator: configA.originator,
    sellerRef: 'Trucki',
    shipperId: 'SHIP-A',
    invoiceNumber: 'TRK-001',
    faceValueLocal: 150000000n,
    issueDay: 0,
    dueDay: 30,
    docHash: 'hash-1',
  };
  const invA = a.registerInvoice(input);
  assert.throws(
    () => b.registerInvoice({ ...input, originator: configB.originator }),
    /duplicate invoice \(any pool\)/,
  );

  const invB = b.registerInvoice({ ...input, invoiceNumber: 'TRK-002', originator: configB.originator });
  a.verifyInvoice(invA.id, 1500n, configA.ops);
  b.verifyInvoice(invB.id, 1500n, configB.ops);
  assert.throws(() => b.fundInvoice(invA.id, configB.originator), /belongs to another pool/);
  assert.throws(() => a.fundInvoice(invB.id, configA.originator), /belongs to another pool/);

  factory.removeAsset('mockUSDT-2', admin);
  b.checkInvariants();
  assert.throws(
    () => factory.createPool({ ...demoConfig('pool-e', 'SPV-X'), asset: 'mockUSDT-2' }, admin),
    /not supported/,
  );
});

test('multi-pool scenario keeps every invariant', () => {
  const r = multiPool();
  for (const c of r.checks) assert.equal(c.ok, true, `${c.label} — ${c.detail}`);
  const steps = Object.fromEntries(r.steps.map((s) => [s.label, s.note]));
  assert.match(steps['Same invoice key registered in pool B'], /REJECTED/);
  assert.match(steps['Pool B trying to fund pool A invoice'], /REJECTED/);
  assert.match(steps['New pool with a removed asset'], /REJECTED/);
  assert.equal(r.snapshots.length, 2);
});

test('full-cycle and stress scenarios keep every invariant', () => {
  for (const r of [fullCycle(), stress()]) {
    for (const c of r.checks) assert.equal(c.ok, true, `${r.key}: ${c.label} — ${c.detail}`);
    assert.ok(r.snapshots.length > 0);
  }
});
