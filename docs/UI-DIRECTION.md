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

Define these once in `packages/ui` and consume them instead of repeating hex values in pages. The visual language follows shadcn preset `b27IKSEC` (`base-rhea`): neutral surfaces, Inter font, restrained primary, and the preset radius scale. These legacy tokens remain as aliases for inline styles while pages move to Tailwind utilities.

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

## Design references (chosen, not from the PRD)

The PRD names no visual references. These are deliberate product choices:

| Source | What we take |
| --- | --- |
| **Aave v3** | Bold, high-contrast numeric values; right-aligned tabular tables; compact rows; strong action hierarchy |
| **Uniswap** | One action card, "you supply / you receive" copy, MAX presets, review-before-sign, clear pending/settled states |
| **Stripe Dashboard / Linear** | Calm density, restrained colour, clear status pills |
| **shadcn neutral preset** | Component language and tokens; full component migration deferred |

### Aave-style numbers and tables

- Monetary values are the loudest thing in a card: `24–32px`, weight `600`, `tabular-nums`, tight letter spacing.
- Table numbers are right-aligned, `tabular-nums`, weight `500–600`; headers are small (`11px`), uppercase, muted.
- Rows use only a bottom border, no vertical borders; generous horizontal padding; about `44px` row height.
- Status stays a small pill with text plus colour, never colour alone.
- Actions are compact, solid for primary and outline for secondary; no large coloured surfaces competing with the numbers.
- The neutral palette stays; Aave's dark/navy theme is a reference for hierarchy, not a colour to copy.

## Component system (shadcn)

We now use real shadcn components, generated from preset `b27IKSEC` (style `base-rhea`, Tailwind v4, Base UI primitives, Inter). Setup:

- Each app has `components.json`, `postcss.config.mjs`, `app/globals.css` with the preset theme, and `@/*` mapped in `tsconfig.json`.
- `app/globals.css` includes `@source "../../../packages/ui/src/**/*.{ts,tsx}"` so Tailwind sees the shared components.
- The generated primitives live once in `packages/ui/src/components/ui/` and are re-exported from `@audacity/ui`, so all four apps use the same implementation.
- `Button`, `Card`, `DataTable`, `Badge`, `EmptyState`, `Notice` and `Advanced` are app-facing wrappers over those primitives. Their public API is unchanged, so pages did not need a rewrite.
- Accordion is used for Advanced disclosures, Tabs for the admin review queue, Dialog for the two-key approval explainer, Select for pool/share/action choices, and Input/Label for all form fields.
- Select labels are passed explicitly to `SelectValue`: Base UI falls back to the raw value when item labels are complex fragments.
- **Badges are for short status values only** — `Verified`, `Funded`, `Late`. They describe something that can change and they are one word or a very short value. Static informational labels such as **Next step**, section headings, descriptive captions, role names and pool names are plain text, never badges. Multi-word text does not go in a badge. Pool names use a small state dot for active/old; full details live in a popover with a truncated address and a copy button.

When adding a component, generate it in an app with the preset, then copy it into `packages/ui/src/components/ui/` with relative imports and export it from `packages/ui/src/index.ts`. Do not generate a second copy into an app's `components/` directory.

## Public Insights and appearance

The public app is the protocol-level view, equivalent to Aave's Insights page. It opens with the headline `StatBand`, then a Protocol section with two real SVG trend cards (cumulative funding advanced and repayments received, from indexed invoice issue dates) and an All Pools table. The 30/90/all filter is a URL parameter, so the charts and every number below it use the same window. No chart library is needed; `TrendCard` draws its own area chart from real values.

Theme is configurable, not forced. `ThemeProvider` persists `system | light | dark` in `localStorage` and toggles the `.dark` class on `<html>`; light is the default. The preset already ships dark tokens, and `UiStyles` mirrors the legacy CSS variables in `.dark` so inline-styled pages follow the theme too.

The public app uses the shadcn sidebar for role navigation (Insights, Originator, Admin, Investor) instead of top-page role cards. There is no separate top header or Get started button; the sidebar is the navigation and brand. The appearance control is a shadcn ButtonGroup in the sidebar footer (System/Light/Dark), while the role apps keep appearance inside the wallet menu. Indexer/pool/source status sits below the headline StatBand, and the testnet-transaction note was removed as too technical. It uses `collapsible="icon"` so the trigger collapses to a fixed icon rail rather than hiding the sidebar; below 1100px it becomes an overlay sheet opened by the trigger. Pool labels in tables show only the pool name; a tooltip carries status, full address and asset, following the Aave information-popup pattern.

The header follows the Aave pattern: the main control says **Get started** while disconnected, and Appearance lives in an ellipsis menu. On the role apps the Get started control opens the Varial connection menu; once connected it shows the wallet address and the menu holds Switch account, Appearance and Disconnect. Public has a Get started link to the originator app and a standalone ellipsis menu.

**Charts:** use the shadcn chart components (Recharts) for all charts. `TrendCard` wraps `ChartContainer`, `AreaChart`, `ChartTooltip` and the preset axes/grid styles, giving hover tooltips, axis labels and a gradient fill. Use `Area` for cumulative series, `Bar` for period comparisons and `Pie` for tranche mix. Do not hand-roll SVG charts or add another chart library.

**Headline values:** monetary figures use a compact dollar-style bold line (USDT is 1:1 with USD, so no conversion is needed) with the full verbose amount and `USDT` as smaller muted text beneath. Counts stay as plain numbers. Captions live in the info-icon tooltip, never as a second line that breaks column alignment.

**Tables:** put the section title outside the card with `TableSection`; the card itself holds only the table, as in Aave's All Assets. Keep the column-and-header structure of the shadcn Table — headers are not optional, and repeating a field name inside every row is bad UI. Take the premium feel from spacing instead: generous horizontal and vertical cell padding, right-aligned tabular numeric columns, compact bold values with the full `USDT` amount as muted text beneath, and quiet row hover. Public → Recent invoices is the first table with this treatment; decide on a global rollout after reviewing it.

**Search:** not implemented for the demo. There are three pools and a few dozen invoices, so the tables are fully scannable and the role apps are action-first. If search is added later, put it on the public track-record tables only.

## The five-second test

A judge should land on a role, look for five seconds, and know **what to do next** without reading documentation. The UI is positioned to make that true with a single device: a **Next step** card directly under the header.

### Next step card

Every role renders one card first:

```text
NEXT STEP
Verify invoice 21 before it can be funded.
                                  [ Verify invoice ]
```

Rules:

1. The card is the first content after the header/status strip.
2. It has a small `NEXT STEP` label, one plain sentence with the reason, and **one filled primary button**.
3. Only one filled button appears in the viewport; every other action is outline or text.
4. The primary button is verb + object: `Register invoice`, `Verify invoice`, `Invest USDT`, `Request cash-out`.
5. When nothing can be done, the card says so plainly: `All caught up. No invoices are waiting for review.`
6. Disabled buttons never appear without an inline explanation next to them. No tooltip-only reasons.
7. Success/error feedback appears beside the button that was pressed, with an explorer link when there is a hash.

### Next action by role

| Role | Condition | Next step |
| --- | --- | --- |
| Public | Always | Understand the value: headline, one-sentence story, links to the three working roles |
| Originator | No pool assigned | Ask admin to assign a pool |
| Originator | No invoices yet | Register invoice |
| Originator | Any invoice is Verified | Fund that invoice — the row button is the primary action and the card links to it |
| Originator | Otherwise | Register invoice |
| Admin | Any `Registered` invoice | Verify the oldest one |
| Admin | No invoices pending, but deposit/withdraw requests exist | Close epoch |
| Admin | Otherwise | All caught up |
| Investor | Identity not approved | Identity pending — ask ops to whitelist this wallet |
| Investor | Has shares, no pending requests | Request cash-out |
| Investor | Otherwise | Invest USDT |

### Positioning for the demo pitch

The public page is the pitch screen. Its first viewport contains:

```text
AudaCity Receivables                    [ Live on Stellar testnet ]

Freight invoices become working capital on Stellar.
An originator uploads a bill, ops verifies it, investors fund the pool,
and the advance is paid onchain.

[ How it works: 1 Register  2 Verify  3 Draw advance  4 Repay ]

[ Explore Originator ]  [ Explore Admin ]  [ Explore Investor ]
```

Then the live numbers and tables follow. The story leads; the data proves it.

### Visual rules for the next step

- Background: `var(--accent-soft)`, border `var(--border)`, radius `var(--radius-card)`.
- Label: 11px uppercase, `var(--text-muted)`.
- Sentence: 16px, `var(--text-primary)`, maximum two lines.
- Primary button: `var(--accent-solid)` with `var(--accent-text)`; outline for secondary.
- On narrow screens the button drops below the sentence but stays inside the layout margins.

### What this is not

It is not a wizard or a forced tour. Users can still reach every action directly. The Next step card only sets priority.

## Non-goals

- No contract changes.
- No merging the four apps into one deployment.
- No KYC provider implementation.
- No changing what the system does — only how it is presented.
