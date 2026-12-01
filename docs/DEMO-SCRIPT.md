# Buildathon demo script

> **Investor-focused handoff:** if someone else is presenting, give them
> [DEMO-HANDOFF.md](./DEMO-HANDOFF.md). It is a self-contained runbook for the live
> `*.trucki.workers.dev` stack. This file is the full four-role pitch script.

For the **Stellar Buildathon** (Stellar Nigeria × Boundless, Nov 25 – Dec 1, 2026). The programme is for new or improved Stellar projects; top teams pitch at the Builder Showcase in Lagos/Accra and can be recommended for SCF InstaAwards up to $15,000 in XLM. Confirm exact submission format on the event page — this script covers both a **5-minute live pitch** and a **2–3 minute recorded video**.

## Positioning (say this first)

> "Freight companies wait 30–90 days to get paid. Audacity turns those invoices into a Stellar pool where investors provide USDT and the trucker gets an advance. Five Soroban contracts handle the registry, pools, vaults and factory. No contract address is ever asked of a user — the apps read them from `/config`. All signing happens in the Varial wallet; the backend never holds a key."

## Before you start (checklist)

- Live stack is up: `https://audacity-api.trucki.workers.dev/health` returns `ok` with lag in the tens (not hundreds); all four apps return HTTP 200. See [DEPLOYMENT.md](./DEPLOYMENT.md).
- Varial set to **Testnet**, with these test identities imported: `originator`, `ops`, `investor-1`, `admin-a`, `admin-b`. Import keys from the CLI keyring; never paste a secret into a doc or chat.
- Pool selector shows `Old` on the deprecated pool; pick the active `CCZG4PSQ…` pool.
- Run the pre-demo checks in [TEST-COVERAGE.md](./TEST-COVERAGE.md) and record that they passed.
- The form generates a fresh invoice reference; do not reuse a demo one.
- Junior tranche must stay ≥15% of pool value; it was topped up to ~15.6% for funding.
- Have `demo/dry-run.log`, `demo/acceptance-sheet.csv` and `docs/ACCEPTANCE.md` open as proof.

## Live demo, 5 minutes

**0:00–0:30 — The problem and the map.** Show `docs/WHAT-ARE-WE-BUILDING.md` or one slide: trucker → invoice → ops verification → pool funding → investor repayment waterfall.

**0:30–1:00 — Public page (`https://audacity-public.trucki.workers.dev`).** Point at the pool list, asset labels with full addresses, and invoice statuses. Say: "Nobody had to paste a contract address."

**1:00–1:45 — Originator (`https://audacity-originator.trucki.workers.dev`).** Switch to the originator account. The pool is already selected for you. Enter customer and amount, accept the generated reference, choose a 45-day payment window, upload a PDF; the SHA-256 appears without anyone typing a hash. Register the bill. Show the success message and tx hash; open it in Stellar Expert.

**1:45–2:30 — Admin verify (`https://audacity-admin.trucki.workers.dev`).** Switch to the ops account. Show the rate card: the live NGN/USDT rate is already filled, with source and timestamp, and refreshes every minute. In *Invoices to review*, press **Verify invoice** on the new bill's row. No ID typing and no rate button to click. Show the onchain result: status changes to Verified.

**2:30–3:00 — Funding.** Back to the originator's *My invoices* table. Press **Fund** on that invoice's row. Explain: "Fund lives with the invoice, not in the new-invoice form." Show it become Funded and the advance amount.

**3:00–3:45 — Admin multisig.** In the *Admin multisig (two signatures)* card: build `pause`, sign with `admin-a`, use **Switch account**, sign with `admin-b`, combine and submit. Say: "Two grown-ups turn their keys before the door opens." Then unpause the same way.

**3:45–4:30 — Investor (`https://audacity-investor.trucki.workers.dev`).** Switch to `investor-1`. Show the KYC status, the pool selector, the Safe/Riskier share explanation, and the **Invest USDT** button with a human amount. Show pending requests and epoch history. Mention that shares are issued at epoch close and that the USDT in the pool is what funds invoices.

**4:30–5:00 — Proof and honesty.** The proof is **onchain**: open the transaction hashes in Stellar Expert and read the invoice/epoch state back from the contracts. The spreadsheet is secondary reconciliation evidence, not the source of truth — the indexer rebuilds its tables from onchain events. Then state the boundaries plainly: testnet with demo keys; free FX sources are a suggestion ops confirms; document files are currently hashes only (encrypted store is next); external audit and production keys are still outstanding.

## Recorded video, 2–3 minutes

Cut to the same spine, shorter:

1. (15s) Public page — pools, invoices, no addresses asked.
2. (30s) Originator — upload → hash → register → tx hash.
3. (25s) Admin — live rate → verify → Verified.
4. (20s) Originator — Fund on the row → Funded.
5. (25s) Admin multisig — two signatures → SUCCESS.
6. (20s) Open one tx hash in Stellar Expert and read the state back onchain; one line on what is not production-ready yet. The spreadsheet is backup evidence, not the data source.

No face needed; a screen recording with a voiceover is enough. End on the repo/README link.

## Judge-friendly claims (with evidence)

| Claim | Show |
| --- | --- |
| Real Stellar integration | Five deployed Soroban contracts; tx hashes in `docs/TESTNET-DEPLOYMENT.md` |
| Auth done properly | 2-of-3 admin multisig, separate ops/keeper/originator keys; `docs/UPGRADE.md` |
| Users don't handle addresses | `/config` + shared labelled pool selector |
| Wallet integration | `@stellar/varial-sdk`, signing only in the wallet, no backend keys |
| Operational depth | Indexer, keeper, API, four apps, replay check, recorded dry run |
| Honest scope | `docs/PRODUCTION-READINESS.md` lists open audit/infra work |

## If something breaks live

- Wrong wallet error → use **Switch account** in the page header.
- `#106` → invoice tenor outside 30–90 days; use a fresh invoice with the form's 45-day default.
- `#109` → junior ratio below 15%; top up the junior tranche and close an epoch.
- Old pool selected → choose the option without `OLD (do not use)`.
- Network/RPC failure → fall back to screenshots and the recorded dry run; do not retry-loop.
