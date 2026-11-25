// Generates a self-contained HTML report from scenario results. No dependencies.

import type { ScenarioResult } from './scenarios.ts';
import { toHuman } from './money.ts';

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

function badges(results: ScenarioResult[]): string {
  const failed = results.reduce((n, r) => n + r.checks.filter((c) => !c.ok).length, 0);
  const passed = results.reduce((n, r) => n + r.checks.filter((c) => c.ok).length, 0);
  return `<div class="cards">
    <div class="card"><span class="num">${results.length}</span><span>scenarios</span></div>
    <div class="card ${failed ? 'bad' : 'good'}"><span class="num">${passed}</span><span>invariant checks passed</span></div>
    <div class="card ${failed ? 'bad' : ''}"><span class="num">${failed}</span><span>failed</span></div>
    <div class="card"><span class="num">${results.reduce((n, r) => n + r.snapshots.length, 0)}</span><span>epoch snapshots</span></div>
  </div>`;
}

function stepsTable(r: ScenarioResult): string {
  const rows = r.steps.map((s) => `<tr><td class="label">${esc(s.label)}</td><td>${esc(s.note)}</td></tr>`).join('');
  return `<h3>Steps</h3><table><thead><tr><th>Action</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function snapshotTable(r: ScenarioResult): string {
  if (!r.snapshots.length) return '<h3>Epoch snapshots</h3><p class="muted">No epoch snapshots in this scenario.</p>';
  const rows = r.snapshots
    .map(
      (s) => `<tr>
        <td>${s.epoch} / ${s.day}</td>
        <td class="n">${toHuman(s.poolValue)}</td>
        <td class="n">${toHuman(s.cash)}</td>
        <td class="n">${toHuman(s.advancesOutstanding)}</td>
        <td class="n">${toHuman(s.accruedIncome)}</td>
        <td class="n">${toHuman(s.seniorValue)}</td>
        <td class="n">${toHuman(s.juniorValue)}</td>
        <td class="n">${toHuman(s.seniorPrice)}</td>
        <td class="n">${toHuman(s.juniorPrice)}</td>
      </tr>`,
    )
    .join('');
  return `<h3>Epoch snapshots <span class="unit">USDT, 7dp</span></h3>
    <div class="scroll"><table><thead><tr><th>Epoch / day</th><th>Pool value</th><th>Cash</th><th>Advances out</th><th>Accrued income</th><th>Senior</th><th>Junior</th><th>Senior px</th><th>Junior px</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function invoiceTable(r: ScenarioResult): string {
  if (!r.invoices.length) return '';
  const rows = r.invoices
    .map(
      (v) => `<tr>
        <td>${v.id}</td><td>${esc(v.shipperId)}</td><td>${esc(v.invoiceNumber)}</td><td>${esc(v.status)}</td>
        <td class="n">${toHuman(v.faceValue)}</td><td class="n">${toHuman(v.advance)}</td>
        <td class="n">${toHuman(v.repaidPrincipal)}</td><td class="n">${toHuman(v.holdbackPaid)}</td>
        <td class="n">${toHuman(v.writeDown)}</td>
      </tr>`,
    )
    .join('');
  return `<h3>Invoices</h3><div class="scroll"><table><thead><tr><th>ID</th><th>Shipper</th><th>Number</th><th>Status</th><th>Face</th><th>Advance</th><th>Principal repaid</th><th>Holdback</th><th>Write-down</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function eventsList(r: ScenarioResult): string {
  if (!r.events.length) return '';
  const rows = r.events
    .map((e) => `<tr><td>${e.day}</td><td class="label">${esc(e.type)}</td><td>${esc(e.detail)}</td></tr>`)
    .join('');
  return `<h3>Event log</h3><div class="scroll max"><table><thead><tr><th>Day</th><th>Event</th><th>Detail</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function checksList(r: ScenarioResult): string {
  const rows = r.checks
    .map((c) => `<li class="${c.ok ? 'ok' : 'fail'}"><strong>${esc(c.label)}</strong>: ${esc(c.detail)}</li>`)
    .join('');
  return `<h3>Invariant checks</h3><ul class="checks">${rows}</ul>`;
}

function chart(results: ScenarioResult[]): string {
  const source = results.find((r) => r.snapshots.length > 1)?.snapshots ?? [];
  if (source.length < 2) return '';
  const w = 900;
  const h = 240;
  const pad = 36;
  const max = source.reduce((m, s) => (s.poolValue > m ? s.poolValue : m), 1n);
  const x = (i: number): number => pad + (i * (w - pad * 2)) / (source.length - 1);
  const y = (v: bigint): number => h - pad - Number((v * BigInt(h - pad * 2)) / max);
  const line = (key: 'poolValue' | 'seniorValue' | 'juniorValue', color: string): string => {
    const points = source.map((s, i) => `${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');
    return `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${points}"/>`;
  };
  const labels = source.map((s, i) => `<text x="${x(i)}" y="${h - 8}" font-size="11" text-anchor="middle" fill="#6b7280">ep${s.epoch}/d${s.day}</text>`).join('');
  return `<h2>Value over epochs <span class="unit">full-cycle scenario</span></h2>
    <div class="scroll"><svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Pool, senior and junior value over epochs">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#d1d5db"/>
      ${line('poolValue', '#2563eb')}${line('seniorValue', '#059669')}${line('juniorValue', '#d97706')}
      ${labels}
    </svg></div>
    <p class="legend"><span style="color:#2563eb">■</span> pool value &nbsp; <span style="color:#059669">■</span> senior &nbsp; <span style="color:#d97706">■</span> junior</p>`;
}

export function renderReport(results: ScenarioResult[]): string {
  const sections = results
    .map(
      (r, i) => `<section id="${esc(r.key)}">
        <h2>${i + 1}. ${esc(r.title)}</h2>
        <p class="desc">${esc(r.description)}</p>
        ${checksList(r)}
        ${stepsTable(r)}
        ${snapshotTable(r)}
        ${invoiceTable(r)}
        ${eventsList(r)}
      </section>`,
    )
    .join('\n');

  const nav = results.map((r) => `<a href="#${esc(r.key)}">${esc(r.title)}</a>`).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Audacity reference model — demo validation</title>
<style>
  :root { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; background: #f9fafb; }
  body { max-width: 1200px; margin: 0 auto; padding: 32px 24px 80px; }
  h1 { font-size: 30px; margin: 0 0 4px; letter-spacing: -0.02em; }
  h2 { font-size: 21px; margin: 36px 0 6px; padding-top: 20px; border-top: 1px solid #e5e7eb; }
  h3 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #4b5563; margin: 24px 0 8px; }
  p.desc { color: #4b5563; margin: 0 0 16px; }
  .subtitle { color: #6b7280; margin: 0 0 24px; }
  .notice { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px 16px; color: #92400e; font-size: 14px; margin-bottom: 24px; }
  nav a { display: inline-block; margin: 0 12px 12px 0; color: #2563eb; font-size: 14px; }
  .cards { display: flex; flex-wrap: wrap; gap: 12px; margin: 20px 0; }
  .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 20px; min-width: 150px; display: flex; flex-direction: column; }
  .card .num { font-size: 26px; font-weight: 650; }
  .card span:last-child { font-size: 12px; color: #6b7280; }
  .card.good .num { color: #059669; } .card.bad .num { color: #dc2626; }
  table { border-collapse: collapse; width: 100%; background: #fff; font-size: 13px; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #eef0f3; vertical-align: top; }
  th { background: #f3f4f6; color: #374151; font-weight: 600; position: sticky; top: 0; }
  td.n { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  td.label { color: #374151; font-weight: 550; white-space: nowrap; }
  .scroll { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 8px; }
  .scroll.max { max-height: 340px; overflow-y: auto; }
  ul.checks { list-style: none; padding: 0; margin: 0 0 8px; font-size: 13px; }
  ul.checks li { padding: 4px 0 4px 20px; position: relative; }
  ul.checks li::before { content: "●"; position: absolute; left: 0; }
  ul.checks li.ok::before { color: #059669; } ul.checks li.fail::before { color: #dc2626; }
  .muted, .unit { color: #9ca3af; font-weight: 400; font-size: 12px; }
  .chart { width: 100%; min-width: 640px; display: block; }
  .legend { color: #4b5563; font-size: 13px; }
  code { background: #f3f4f6; padding: 1px 5px; border-radius: 4px; font-size: 12px; }
</style></head><body>
  <h1>Audacity Receivables — reference model</h1>
  <p class="subtitle">Demo validation for the pool accounting, before any Soroban contract code exists.</p>
  <div class="notice"><strong>This is a model, not a chain.</strong> It runs deterministically in Node from the PRD rules. Use it to validate the economics and the waterfall; the Soroban contracts are the oracle's future implementation, verified against these same invariants.</div>
  <nav>${nav}</nav>
  ${badges(results)}
  ${chart(results)}
  ${sections}
  <h2>Model rules</h2>
  <table><tbody>
    <tr><td class="label">Amounts</td><td>bigint smallest units, 7 decimals; round in the pool's favour</td></tr>
    <tr><td class="label">Advance</td><td><code>A = F × advance rate</code>, rounded down</td></tr>
    <tr><td class="label">Discount</td><td><code>D = A × discount rate × days / 365</code>, accrued over the tenor</td></tr>
    <tr><td class="label">Waterfall</td><td>principal → income → servicing fee → protocol fee → seller holdback</td></tr>
    <tr><td class="label">Pool value</td><td>cash + outstanding advances + accrued income</td></tr>
    <tr><td class="label">Tranches</td><td>junior = pool value − senior; senior capped at pool value; junior takes first loss</td></tr>
    <tr><td class="label">Epoch close</td><td>accrue → write-downs → senior yield → price → settle deposits → settle withdrawals oldest-first</td></tr>
    <tr><td class="label">Invariants</td><td>tranche values sum to pool value; no negative prices or supplies; cash and escrow non-negative; repaid amounts never exceed accrued obligations</td></tr>
  </tbody></table>
</body></html>`;
}
