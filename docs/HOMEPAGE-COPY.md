# Homepage copy deck — review only

> Status: **not approved for implementation.** This reconciles the design artifact
> "Audacity Homepage Sections" with [PRD.md](./PRD.md) and the live API. It is a copy deck,
> not a build plan. No code, contracts or data model are implied by this document.

## Ground rules

1. **USDT is the pool currency.** Naira appears only as invoice face value, converted at funding
   (`face_value_local`, `fx_rate`). Never show a "naira pool" or payouts in USDC.
2. **No invented returns.** Every number comes from `/config`, `/pool-config`, `/pools`,
   `/stats`, `/invoices` or `/fx-rate` at page load. The design's 24% / 18% / 16.5% / 22% / 23%
   and $312,400 / ₦120M / $750,000 figures do not come from our data.
3. **One originator per pool.** Not "one SPV per pool". The SPV in the PRD is the pilot
   originator entity, not a promise of ring-fenced legal entities for every pool.
4. **Truck pools are planned, not available.** No truck ownership, rental terms, fleet returns
   or monthly USDC payouts.
5. **Trip card is illustrative** until a real GPS source exists. No coordinates, tonnage or
   "in transit" state.
6. Every CTA lands on an app that exists: Public (`receivables.audacitydao.com/public`),
   Investor (`receivables.audacitydao.com/investor`), or an on-page anchor. The team has chosen
   a separate marketing homepage at `audacitydao.com` / `www.audacitydao.com`.

---

## 1. Hero

**Headline (keep):** Earn from the goods moving across Africa.

**Subhead (rewrite):** Audacity pools USDT into freight invoices that shippers have confirmed.
Every advance, repayment and loss is recorded on Stellar.

**Buttons:** `Explore pools` → Public app · `See how it works` → #how-it-works ·
`Estimate returns` → #calculator

**Trip card — illustrative, from a real testnet invoice:**

| Line | Copy | Source / note |
| --- | --- | --- |
| Label | Illustrative trip · testnet invoice | Must be visible, not tooltip-only |
| Route | Lagos → Kano | Use the invoice's route if one is added; otherwise shipper id + seller ref |
| Invoice | `{{seller_ref}} · {{invoice_number}}` | `/invoices` |
| Face value | `{{face_value_local}}` naira | `/invoices`, labelled as invoice face value |
| Due | `{{due_date}}` | `/invoices` |
| Status | Funded / Repaid / Late | `/invoices` |

**Fine print under hero:** Testnet demo with mock USDT. Trip details are illustrative; the
invoice behind them is real. Pools and track record are live from the API.

---

## 2. Problem

**Headline (keep):** Africa's freight runs on capital it can't get.

**Body (keep):** Haulage operators have the contracts and the demand, but not the cash.
Investors have the cash, but no way into the assets. The two rarely meet.

**Line (keep):** Audacity connects the two.

**Small label:** The problem

No changes needed. No claims about returns, trucks or legal structures.

---

## 3. What you can back

**Headline (replace "Two ways to earn"):** Freight invoices, in one ring-fenced pool.

**Tile 1 — Freight pools**
Fund invoices for deliveries already made. Shippers confirm the invoice before the pool pays,
and repay within the 30-day cycle. Pool asset: USDT.

**Tile 2 — One originator per pool**
Each pool belongs to one originator. A bad invoice in one pool cannot use capital from another.
*(This is implemented locally in the `pool_originators` assignment table; it is not yet deployed.)*

**Tile 3 — Two layers of risk**
Senior shares grow toward a target rate. Junior capital takes losses first, up to the pool's
junior cushion. Both are settings on the pool, not promises.
*Source: `senior_target_rate_bps`, `min_junior_ratio_bps` from `/pool-config`.*

**Tile 4 — Recorded onchain**
Every deposit, advance, repayment and loss is on Stellar. Anyone can check the track record
without logging in.
*Source: indexer + Public app.*

**Do not include:** a "Truck pools" tile in this section. See §5 for the single placeholder.

---

## 4. How it works

**Headline (keep):** From highway to payout.

**Intro (keep):** Every pool earns the same way: real goods delivered for real shippers, with
each step recorded as it happens.

| Step | Copy | Why it changed |
| --- | --- | --- |
| 1 · The invoice is registered | A trucker delivers the goods. The shipper confirms the invoice, and ops records it onchain. | No GPS tracking exists; "every trip is tracked" is not true. |
| 2 · The shipper confirms | Ops checks the documents and the shipper's confirmation before the pool advances cash. | Matches `verify` in the PRD. |
| 3 · The shipper pays | The shipper pays the collection account. Ops converts the repayment to USDT and posts it onchain. | The contract does not control a bank account. |
| 4 · Your position updates | Share values change at each cycle close. You can request a withdrawal then, if there is free cash. | No direct payout to the investor's wallet at close. |

---

## 5. Pools

**Headline (replace "Real assets you can invest in today"):** The freight pool, live on testnet.

**Intro:** One pool, funded with mock USDT on Stellar testnet. Its numbers below are read from
the API, not typed into this page.

**Primary card — one per active freight pool:**

| Field | Copy | Source |
| --- | --- | --- |
| Name | `{{id}}` / `{{assetLabel}}` | `/pools`, `/config.assetLabels` |
| Description | Invoices for completed deliveries, confirmed by the shipper and repaid in the 30-day cycle. | PRD scope |
| Pool value | `{{poolValue}}` USDT | `/pools` |
| Senior target | `{{senior_target_rate_bps / 100}}%` a year | `/pool-config` — currently 10% |
| Cycle | `{{cycle_days}}` days | `/pool-config` — currently 30 |
| Junior cushion | `{{min_junior_ratio_bps / 100}}%` | `/pool-config` — currently 15% |
| Track record | `{{funded}}` funded · `{{repaid}}` repaid · `{{late}}` late · `{{defaulted}}` defaulted | `/stats` |
| Badge | Testnet · mock USDT | Static, honest |

**Button:** `Invest in this pool` → Investor app.

**Naira amounts:** only where an invoice is shown, e.g. "Invoice face value ₦150,000,000,
converted to USDT at funding." Never as pool size or target.

**Truck pool placeholder — one tile, not two:**

- Visual: the same card shell, muted background, no figures, no return number, no CTA.
- Bold overlay: **COMING SOON**
- Line: "Truck pools are planned. Nothing to invest in yet."
- Reason: blurring real 18% / $312,400 figures behind an overlay does not remove the claim;
  people can still read and screenshot it. An empty placeholder preserves the visual slot
  without asserting a number the team has not built.

**Footnote:** Testnet figures. Mock USDT. Target rates are settings, not guaranteed returns.

---

## 6. Returns calculator

**Headline (keep):** See what your money moves.

**Intro (rewrite):** Pick a pool and an amount. See how the senior target accrues over a 30-day
cycle, and where the risk sits.

**Controls:** Pool tabs = active freight pools only · amount input + presets ·
`Expected` / `Conservative` / `Downside` scenario buttons. Drop `vs US T-bills` unless a dated
source is supplied.

**Outputs:**

| Label | Copy | Source / rule |
| --- | --- | --- |
| Main number | Estimated value after 12 months | `{{amount}} × (1 + seniorTarget/100 × 365/365)` at Expected |
| Per-cycle line | Estimated value added each 30-day cycle | `annualDown(amount, seniorTargetBps, cycleDays)` — the same math as `packages/shared/src/reference/model.ts` |
| Risk line | Junior capital takes losses first, up to `{{min_junior_ratio_bps / 100}}%` of the pool. | `/pool-config` |
| Timing | Cycle closes are set by ops, not a fixed calendar date. Withdrawals settle from free cash at close; shortfalls roll over. | PRD flow 8 |

**Do not use the label "Monthly payout".** The contract accrues yield to share value each
cycle; it does not pay cash monthly. A withdrawal is a request settled at epoch close, possibly
partially, possibly rolled over.

**Worked example for copy review only:** with the live 10% annual target and a 30-day cycle,
10,000 USDT accrues roughly 82 USDT per cycle. The design's "24% / $150 monthly" figures do not
apply to this pool.

**Footnote:** Expected uses the pool's live senior target, accrued per 30-day cycle. Targets are
not guarantees. Losses hit junior capital before senior. Sample figures for design review.

---

## 7. Footer

> Testnet with demo keys and mock USDT. No real funds. The track record comes from a recorded
> testnet dry run. The FX rate is a suggestion ops confirms. External audit and production keys
> are still outstanding. Truck pools are planned, not available.

---

## Open decisions before any build

1. **Homepage host — decided by the team.** A separate homepage Worker serves root/`www`. Public
   moves to `receivables.audacitydao.com/public`; Investor, Admin and Originator move to
   `receivables.audacitydao.com/investor`, `/admin` and `/originator`. A future truck system gets
   `truck.audacitydao.com`. This supersedes the earlier four-app constraint: it adds a homepage
   app. The old app subdomains should stay as aliases during migration. Local proof that vinext
   supports `basePath` is recorded in the conversation; no routing change has been deployed.
2. **GPS trip data.** Illustrative card from a real invoice (no new subsystem), or a genuine
   provider feed with ingestion, consent and an offchain store. Recommendation: illustrative now.
3. **Truck cards.** One muted "COMING SOON" placeholder (recommended), two blurred cards with
   sample figures, or removed entirely. The team has not started truck pools.
4. **Return figures.** None hardcoded. If the team wants a headline percentage, it must be the
   pool's live `senior_target_rate_bps`, labelled as a target, not a return.
5. **Naira display.** Allowed only as invoice face value with the conversion note; not as a pool
   currency or pool size.

The investor app artifact is out of scope for this deck and needs its own alignment pass.
