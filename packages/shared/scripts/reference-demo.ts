// Run the chain-free reference model and write a self-contained HTML report.
// Usage: pnpm --filter @audacity/shared reference:demo

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { allScenarios } from '../src/reference/scenarios.ts';
import { renderReport } from '../src/reference/report.ts';
import { toHuman } from '../src/reference/money.ts';

const outDir = fileURLToPath(new URL('../../../demo/', import.meta.url));
await mkdir(outDir, { recursive: true });

const results = allScenarios();
await writeFile(`${outDir}report.html`, renderReport(results), 'utf8');

const csv = ['scenario,epoch,day,pool_value,cash,advances_outstanding,accrued_income,senior_value,junior_value,senior_price,junior_price'];
for (const r of results) {
  for (const s of r.snapshots) {
    csv.push([
      r.key, s.epoch, s.day,
      toHuman(s.poolValue), toHuman(s.cash), toHuman(s.advancesOutstanding), toHuman(s.accruedIncome),
      toHuman(s.seniorValue), toHuman(s.juniorValue), toHuman(s.seniorPrice), toHuman(s.juniorPrice),
    ].join(','));
  }
}
await writeFile(`${outDir}epochs.csv`, csv.join('\n') + '\n', 'utf8');

let passed = 0;
let failed = 0;
for (const r of results) {
  const ok = r.checks.filter((c) => c.ok).length;
  const bad = r.checks.filter((c) => !c.ok).length;
  passed += ok;
  failed += bad;
  console.log(`${bad ? 'FAIL' : 'PASS'}  ${r.key.padEnd(12)} ${ok} checks, ${r.steps.length} steps, ${r.snapshots.length} snapshots`);
  for (const c of r.checks.filter((x) => !x.ok)) console.log(`      ${c.label}: ${c.detail}`);
}
console.log(`\n${passed} passed, ${failed} failed`);
console.log(`Report: ${outDir}report.html`);
console.log(`Spreadsheet input: ${outDir}epochs.csv`);
if (failed > 0) process.exitCode = 1;
