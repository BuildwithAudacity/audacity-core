// Executes the shared scenario JSON against the reference model and writes the
// expected snapshots consumed by the Rust contract differential test.

import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ReferencePool } from './model.ts';
import { demoConfig } from './scenarios.ts';
import { localToPool, toHuman } from './money.ts';

const outDir = fileURLToPath(new URL('../../../../demo/differential/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const scenarioPath = fileURLToPath(new URL('../../../../demo/scenarios/differential.json', import.meta.url));
const scenario = JSON.parse(readFileSync(scenarioPath, 'utf8'));

const base = demoConfig('differential-cycle');
const cfg = {
  ...base,
  advanceRateBps: BigInt(scenario.config.advanceRateBps),
  discountRateBps: BigInt(scenario.config.discountRateBps),
  seniorTargetRateBps: BigInt(scenario.config.seniorTargetRateBps),
  servicingFeeBps: BigInt(scenario.config.servicingFeeBps),
  protocolFeeBps: BigInt(scenario.config.protocolFeeBps),
  cycleDays: scenario.config.cycleDays,
  minTenorDays: scenario.config.minTenorDays,
  maxTenorDays: scenario.config.maxTenorDays,
  minJuniorRatioBps: BigInt(scenario.config.minJuniorRatioBps),
  lateAfterDays: scenario.config.lateAfterDays,
  defaultAfterDays: scenario.config.defaultAfterDays,
  lateThresholdCount: scenario.config.lateThresholdCount,
  concentrationCapBps: BigInt(scenario.config.concentrationCapBps),
  depositCapPerWallet: BigInt(scenario.config.depositCap),
  approvedShippers: scenario.config.shippers,
};

const pool = new ReferencePool(cfg);
const snapshots: Record<string, string>[] = [];
let currentDay = 0;

function record(label: string): void {
  const s = pool.snapshot();
  snapshots.push({
    label,
    epoch: String(s.epoch),
    day: String(s.day),
    cash: toHuman(s.cash),
    poolValue: toHuman(s.poolValue),
    seniorValue: toHuman(s.seniorValue),
    juniorValue: toHuman(s.juniorValue),
    seniorPrice: toHuman(s.seniorPrice),
    juniorPrice: toHuman(s.juniorPrice),
    seniorSupply: toHuman(s.seniorSupply),
    juniorSupply: toHuman(s.juniorSupply),
  });
}

for (const op of scenario.operations) {
  if (op.day !== currentDay) {
    pool.tick(op.day);
    currentDay = op.day;
  }
  switch (op.op) {
    case 'whitelist':
      pool.addWhitelist(op.wallets);
      break;
    case 'deposit':
      pool.requestDeposit(op.wallet, op.tranche, BigInt(op.amount));
      break;
    case 'withdraw':
      pool.requestWithdraw(op.wallet, op.tranche, BigInt(op.shares));
      break;
    case 'closeEpoch':
      pool.closeEpoch();
      record(op.label ?? `epoch-${op.day}`);
      break;
    case 'register':
      pool.registerInvoice({
        originator: cfg.originator,
        sellerRef: op.seller,
        shipperId: op.shipper,
        invoiceNumber: op.number,
        faceValueLocal: BigInt(op.faceLocal),
        issueDay: 0,
        dueDay: op.dueDay,
        docHash: `hash-${op.id}`,
      });
      break;
    case 'verify':
      pool.verifyInvoice(op.id, BigInt(op.fxRate), cfg.ops);
      break;
    case 'fund':
      pool.fundInvoice(op.id, cfg.originator);
      break;
    case 'repay': {
      const inv = pool.invoices.get(op.id);
      if (!inv) throw new Error(`unknown invoice ${op.id}`);
      const amount = localToPool(inv.faceValueLocal, BigInt(op.fxRate));
      pool.postRepayment(op.id, amount, `repay-${op.id}`);
      break;
    }
    case 'markLate':
      pool.markLate(op.id, cfg.ops);
      break;
    case 'markDefault':
      pool.markDefault(op.id, cfg.ops);
      break;
    case 'recover':
      pool.postRecovery(op.id, BigInt(op.amount), `recovery-${op.id}`);
      break;
    default:
      throw new Error(`unknown operation ${op.op}`);
  }
  pool.checkInvariants();
}

const invoices = Array.from(pool.invoices.values()).map((v) => ({
  id: String(v.id),
  status: v.status,
  advance: toHuman(v.advance),
  principal: toHuman(v.repaidPrincipal),
  income: toHuman(v.repaidIncome),
  fees: toHuman(v.servicingFeePaid + v.protocolFeePaid),
  holdback: toHuman(v.holdbackPaid),
  writeDown: toHuman(v.writeDown),
}));

writeFileSync(
  `${outDir}expected.json`,
  JSON.stringify({ scenario: scenario.id, snapshots, invoices }, null, 2) + '\n',
  'utf8',
);

console.log(`Wrote ${outDir}expected.json: ${snapshots.length} snapshots, ${invoices.length} invoices`);
