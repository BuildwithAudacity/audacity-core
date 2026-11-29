# UI direction

## Scope and decision

We keep **four apps on four hostnames** for the buildathon, but they share one visual language and one information architecture. We are not merging them into one app yet.

| App | Role | Hostname |
| --- | --- | --- |
| Public | Viewer | `audacity.example.com` |
| Originator | Seller/SPV | `originator.audacity.example.com` |
| Admin | Ops and admin | `admin.audacity.example.com` |
| Investor | Investor | `investor.audacity.example.com` |

The revamp is about **visual design** and **information architecture** — what each role sees, and in what order.

## Principles

1. **One voice.** Same words for the same thing everywhere: Customer, Invoice amount, Funding received, Safe/ Riskier share, Invest USDT, Request cash-out, Draw advance.
2. **One primary action per card.** Secondary actions are smaller and follow it. No wall of unrelated buttons.
3. **Feedback where you acted.** Every button shows its result or error immediately beside it, with an explorer link when a hash exists. No messages stranded at the bottom of the page.
4. **No developer plumbing in the normal view.** Addresses, 7dp units, request IDs, event names and raw Wasm hashes live behind **Advanced** disclosures.
5. **State at a glance.** Role, network, wallet, KYC where relevant, indexer lag, pool active/old, request pending/settled, and document fingerprint status are visible without opening logs.
6. **Plain, calm, specific.** No idioms, no exclamation marks, no blame in errors. Errors say what failed and what to do next.

## Shared shell

Every app starts with the same header band:

```text
AudaCity Receivables        [Role badge]   [Network: Testnet]   [ wallet… ] [Switch account]
```

Under it, a thin status strip where relevant:

```text
Indexer: up to date      Pool: Freight Pool I — Mock USDT      Identity: approved
```

The role badge is a label, not a control. Because the apps stay separate, navigating between roles is a link to the other hostname, not an in-place role switch. The wallet switcher is the only shared control that changes who signs.

## Visual tokens

Define these once in `packages/ui` and consume them instead of repeating hex values in pages. The palette follows the neutral `rhea` style of shadcn preset `b27GcrRo`: neutral surfaces, Inter-style font stack, lucide-like icon sizing and the default radius scale. A full shadcn component migration is deliberately deferred until after the demo.

| Role | Token | Starting value |
| --- | --- | --- |
| Page background | `--bg-page` | `#f7f8fa` |
| Card surface | `--bg-surface` | `#ffffff` |
| Primary text | `--text-primary` | `#111827` |
| Secondary text | `--text-secondary` | `#6b7280` |
| Border | `--border` | `#e5e7eb` |
| Accent / primary action | `--accent-solid` | `#2563eb` |
| Success text | `--success-text` | `#166534` |
| Success surface | `--success-bg` | `#dcfce7` |
| Warning text | `--warning-text` | `#92400e` |
| Warning surface | `--warning-bg` | `#fffbeb` |
| Danger text | `--danger-text` | `#991b1b` |
| Danger surface | `--danger-bg` | `#fee2e2` |

Measure rendered contrast pairs after implementation; do not claim a pair passes from the token value alone. Never carry meaning by color alone — pair it with text or an icon.

Shape and motion:

- Cards: `12px` radius, `1px` border, no decorative shadow.
- Inputs and buttons: `8px` radius.
- Badges: `999px` radius.
- Grouping: `8px` inside a group, `16px` or more between groups.
- Alignment: shared `16px` edges; no full-width edge-to-edge buttons in content.
- Interactive feedback: `150ms` opacity or background transition, no `transition: all`.
- Press: `scale(0.96)` over `150ms` ease-out, disabled controls never scale.
- All motion behind `prefers-reduced-motion: no-preference`; reduced motion gets an opacity cross-fade.

Typography:

- Page title `30px / 1.2 / 700`, letter spacing `-0.02em`.
- Card title `16px / 1.3 / 600`.
- Body `14px / 1.5 / 400`.
- Helper text `12px`, never below `11px`.
- Numeric columns use `font-variant-numeric: tabular-nums`.
- Inputs are at least `16px` on small screens to avoid iOS zoom.

## Shared components to build in `packages/ui`

| Component | Job |
| --- | --- |
| `AppHeader` | Product name, role badge, network badge, wallet button and switcher |
| `StatusStrip` | Role-specific status items, separated by space |
| `Card` | Existing card, with consistent heading and one primary action |
| `DataTable` | Existing table, with formatted cells and tabular numbers |
| `PoolBadge` / `StatusBadge` | Active/old pool and invoice/request state, text plus color |
| `ActionResult` | Inline result/error beside the action, with optional explorer link |
| `Amount` | Human 7dp formatting for USDT and shares |
| `EmptyState` | What this place is, why it is empty, one next action |
| `Advanced` | Disclosure for technical fields |

## Information architecture per role

### Public

1. Stats strip: pools, invoices, funded, repaid, overdue/written off.
2. Originator track record.
3. Pools: label, readable asset name, full asset address.
4. Recent invoices: ID, Customer, Pool badge, Status, Invoice amount, Funding received, Repaid.

No wallet actions.

### Originator

1. Status: network, wallet, assigned pools.
2. My invoices: ID, Customer, Pool badge, Status, Invoice amount, Funding received, Repaid, Fund action.
3. Submit an invoice: Customer → Invoice reference → Invoice amount → Payment window → Document → Register invoice.
4. Advanced: pool selector.

### Admin

1. Status: network, ops wallet, indexer lag.
2. Pool context selector — used only by pool-wide actions.
3. Invoices to review: Verify and Select for risk per row.
4. Exchange rate: live, auto-refreshing, custom override and pause.
5. Whitelist wallets.
6. Close epoch.
7. Risk and repayments for the selected invoice.
8. Admin multisig: action-specific fields, four signing steps, parameters behind Advanced.

### Investor

1. Status: network, identity/KYC, wallet.
2. Pool choice.
3. Your position: Safe and Riskier shares.
4. Invest USDT.
5. Request cash-out.
6. Pending requests with Cancel per row.
7. Epoch history.

## Responsive and accessibility rules

- Hold the expanded layout until it stops fitting; breakpoints come from content.
- At 320px and 200% zoom, no horizontal scrolling and no clipped actions.
- Every control has a visible label and a visible focus indicator.
- Results and errors go in a polite live region; urgent errors in an alert.
- Inputs use `aria-describedby` for helper text.
- Native `<button>` and `<label>` before custom widgets.
- Checker, focus, zoom and screen-reader passes after each role is migrated.

## Delivery order

1. Add tokens and shared shell components in `packages/ui`.
2. Migrate Public — simplest, no wallet actions.
3. Migrate Originator.
4. Migrate Admin.
5. Migrate Investor.
6. Run `pnpm smoke`, a browser pass at each viewport, and update `docs/TEST-COVERAGE.md`.

## Non-goals

- No contract changes.
- No merging the four apps into one deployment.
- No KYC provider implementation.
- No changing what the system does — only how it is presented.
