# Demo handoff — investor app is the main stage

This is the runbook for the teammate who will **present** the project. It assumes no prior
knowledge of the code. Everything below is on the **live testnet stack**, not localhost.

The demo is investor-first: the audience should leave with one idea —

> "A trucker's invoice becomes a Stellar pool. Investors put USDT in, the trucker gets an
> advance, and everyone can see what happened. No one pastes a contract address and no one
> on our team holds the investor's key."

Allow **20 minutes of setup** and **4 minutes on stage**.

---

## 1. What you need before you start

| Need | What to use | Notes |
| --- | --- | --- |
| A laptop with Chrome or Edge | Your own browser | Use a clean profile or an incognito window so no old wallet sessions appear. |
| Varial wallet extension | Install from `varialwallet.com` | This is the Stellar wallet used by the apps. Signing happens here, never on our backend. |
| The demo investor key | Import **`investor-1`** into Varial | Address `GBV6R4DW…ZW6PF` (full address below). It already has testnet XLM, mock USDT and KYC `passed`. Do **not** use a real/mainnet account or real money. |
| The secret key for `investor-1` | Ask the repo owner for it through a secure channel | Export it yourself with `stellar keys secret investor-1`. Never paste it into chat, a doc, or a screenshot. |
| Varial network | **Testnet** | Network passphrase: `Test SDF Network ; September 2015`. A wallet on the wrong network cannot sign these transactions. |
| Optional: a backup | Screenshots + recorded dry run | See §7. Use these if the network or wallet fails live. |

**Do not create a fresh wallet for the demo.** A new wallet has no KYC record and no mock
USDT, and the "Verify identity" button needs Persona credentials that are still pending.
If you want to show a new investor later, ask the repo owner to seed that wallet's KYC,
whitelist and USDT first.

### Test identities (for context, not for typing into the UI)

| Role | Address | Where it is used |
| --- | --- | --- |
| Investor (demo wallet) | `GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF` | Investor app — this is the one you import |
| Originator | `GAIUDJPZAUIUK6TQ3URMIEOFH7YPK6APMYBK3SVF32C2OOUFNDQOLZQ2` | Originator app (optional cameo) |
| Ops | `GB42CYCD6T3NBODLN2HSXZAYNBFOSGDXAHYANT33UUWVEFTEB5HODTPZ` | Admin app (optional cameo) |
| Active pool | `CCZG4PSQ…` | Select this one; ignore the "Old" pool |

You never type these addresses into the app. The apps read them from the API's `/config`.
They are listed here only so you can recognise the right account in Varial.

---

## 2. Live URLs (save these in your browser bookmarks)

| What | URL |
| --- | --- |
| **Investor app — main stage** | `https://audacity-investor.trucki.workers.dev` |
| Public track record | `https://audacity-public.trucki.workers.dev` |
| Originator app | `https://audacity-originator.trucki.workers.dev` |
| Admin console | `https://audacity-admin.trucki.workers.dev` |
| API health (not a website) | `https://audacity-api.trucki.workers.dev/health` |
| API config | `https://audacity-api.trucki.workers.dev/config` |

Explorer for proof: `https://stellar.expert/explorer/testnet`

---

## 3. 60-second preflight (do this before the audience arrives)

1. Open `https://audacity-api.trucki.workers.dev/health`. You want `"status":"ok"` and
   **`lag` below about 30**. The indexer runs once a minute, so a small lag between runs is
   normal; hundreds means it is behind. Tell the repo owner if it keeps growing, do not
   present it as normal. (The Workers plan upgrade is meant to keep this near zero.)
2. Open the investor app. Confirm there is **no** red banner saying "Indexer API
   unavailable" or "Data unavailable".
3. Click **Get started** (top right) and connect `investor-1`. Confirm the top-right button
   shows `GBV6R4DW…ZW6PF`. **The selector currently opens on `second-asset-pool-ii`
   (`CCUGFH3S…`)**, where `investor-1` has 11,000 Safe shares and one receipt token. For the
   demo, switch it to **freight-pool-i (`CCZG4PSQ…`)** — that is where the two share types
   and the larger balances are (see §6a). This default selection does not yet follow
   `/config.defaultPool`.
4. Confirm the tables are populated: *Your position*, *Your share tokens* (SR and JR),
   *Pending requests*, *Epoch history*.
5. Have a Varial popup ready — the first signing may take a few seconds.

If step 2 or 3 fails, stop and use the fallback in §7. Do not retry-loop in front of an
audience.

---

## 4. The 4-minute investor demo — what to click and what to say

### 0:00–0:30 — The idea (no screen needed)

Say:

> "Freight companies wait 30–90 days to be paid. Audacity turns those invoices into a
> Stellar pool. Investors provide USDT, the trucker gets an advance, and the customer's
> repayment flows back. Five Soroban contracts handle the registry, pools, vaults and
> factory — but nobody using the app ever sees a contract address."

### 0:30–1:15 — Open the investor app

Open `https://audacity-investor.trucki.workers.dev`.

Point out, in this order:

- The **sidebar** (Protocol / Insights / role apps) — one design system across all four apps.
- The **next-step card** — one sentence, one reason, one action. This is the app's way of
  telling the investor what to do without jargon.
- The **stat band** — Safe shares, Riskier shares, Pending requests, Last epoch value.
  Expected baseline for `investor-1` on **freight-pool-i (`CCZG4PSQ…`)**: **Safe 500,000**,
  **Riskier ≈ 40,076**, several pending requests. On the default `second-asset-pool-ii`
  view it shows **Safe 11,000** and no riskier shares. Small changes are fine if someone has
  been testing.

Say:

> "Safe shares are steadier. Riskier shares take losses first but can earn more. The words
> change with the numbers — nothing here asks you to understand a smart contract."

### 1:15–2:00 — Position and receipt tokens

Scroll to **Your position** and **Your share tokens**.

- Show the two share types and their balances.
- In *Your share tokens*, show the **SR** and **JR** tokens and the shortened receipt
  contract link. Click one link and let the explorer tab open — this is the proof that the
  tokens are real onchain contracts, not a database row.

Say:

> "Shares are issued when ops closes an epoch. Until then your deposit is a pending request.
> The receipt tokens stay in your own wallet — the backend never holds a key."

### 2:00–3:00 — Invest USDT (the money moment)

Scroll to **Invest USDT**.

1. Leave **Safe share (Senior)** selected (or switch to **Riskier share (Junior)** to show
   the choice).
2. Set **Amount (USDT)** to `100` — a small, human number.
3. Click **Invest USDT**.
4. Varial opens. Approve the transaction.
5. Show the success message with the **View transaction** link, and open it in Stellar
   Expert. Let the audience see a real testnet transaction hash.

Say:

> "Your USDT moved into the pool now; the shares are issued at the next epoch close. That's
> why you see a new row under Pending requests, not a new share balance yet."

Do **not** run a "close epoch" from the investor app — only ops does that, from the admin
app. If asked, say share prices are settled at that monthly close.

### 3:00–3:45 — Cash-out and cancel

Scroll to **Request cash-out**.

1. Choose a share type, enter `100` shares, click **Request cash-out**, approve in Varial.
2. Show the new **Cash-out** row under *Pending requests*.
3. Click **Cancel request** on that row, approve in Varial, and show it disappear/change
   status. This demonstrates that the investor stays in control before settlement.

Say:

> "Requests only settle at epoch close. Until then, you can cancel."

### 3:45–4:00 — Close the loop on the public page

Open `https://audacity-public.trucki.workers.dev` in a second tab.

Show the headline numbers and the invoice/pool tables. Say:

> "This is the same pool, seen by anyone — no login. The numbers here come from indexed
> onchain events, and the indexer can rebuild them from the chain."

Then state the boundaries honestly:

> "This is testnet with demo keys. The live FX rate is a suggestion ops confirms, document
> files are currently stored as hashes only, and an external audit and production keys are
> still outstanding."

---

## 5. Optional 30-second cameo (only if asked)

- **Originator** (`.../audacity-originator...`): "My invoices" table — 24 invoices, statuses.
  Do not register a new invoice live unless you have time.
- **Admin** (`.../audacity-admin...`): show the review queue, the *Collections and defaults*
  table (real due dates), the *Requests waiting* table under *Close the epoch*, and the
  KYC/whitelist table with real onchain state. Do not sign an ops or multisig action live;
  it needs the right wallet key and several minutes. Ops buttons stay disabled when the
  wrong wallet is connected.

Keep the focus on the investor app. The investor flow is the story.

---

## 6a. Why a wallet can show zero position and only one share token

This is the most common question about the investor screen. The answer has three parts.

**When are the tokens minted?** Not when you press *Invest USDT*. That press creates a
**pending request** and moves USDT into the pool. The actual vault tokens are minted into the
investor's own wallet when **ops closes an epoch** (`close_epoch` in the admin app). After
that, the indexer sees the mint events and the position appears. So there is a short delay
after epoch close — it is not instant, and it also depends on the indexer being caught up.

**What are the rows in "Your share tokens"?** They are the **vault contracts for the selected
pool**, not a list of the investor's deposits. The balance column is looked up from indexed
vault events for the connected wallet. That is why a wallet with no position still sees a
token row with balance `0`, and why the number of rows depends on the pool:

| Pool | Vaults shown |
| --- | --- |
| Active `CCZG4PSQ…` (freight-pool-i) | **SR** (Safe) and **JR** (Riskier) |
| `CCUGFH3S…` (second-asset-pool-ii) | **SR** only |

The `$11K` in the stat band is the **pool's last epoch value**, not the investor's balance.

**Why the screenshot showed zero.** That wallet shows *"Identity: Not approved yet"* and had
the second-asset pool selected. Positions are **per pool and per wallet**: a deposit made in
one pool does not appear in another. `investor-1` is KYC-`passed` and has indexed positions
in **freight-pool-i (`CCZG4PSQ…`)** (**Safe 500,000**, **Riskier ≈ 40,076**) and 11,000 Safe
shares in `second-asset-pool-ii` (`CCUGFH3S…`). The app currently opens on the second-asset
pool, so switch to `CCZG4PSQ…` for the two-token view. Use `investor-1` and that pool for the
demo.

**Are the tokens real?** Yes. `SR` and `JR` are Soroban token contracts minted onchain to the
investor's wallet at epoch close. The contract link in the table opens Stellar Expert so the
audience can verify it. Our backend never holds or mints these tokens — it only reads indexed
events to display the balance. A fresh deposit during the demo will show as a *pending
request*, not as a new token balance, until the next epoch close.

## 6. Things that can look wrong but are not

| What you see | What to do |
| --- | --- |
| An "Old" option in a pool selector | Ignore it. Choose the active pool (`CCZG4PSQ…`). It is kept for historical data only. |
| Sidebar says "Indexer: N ledgers behind" | It was stuck on the Free Workers plan. After the Paid upgrade it settles in the tens; hundreds means it is behind. If it keeps growing, tell the repo owner before going live. The simple explanation is in [WHY-WORKERS-PAID.md](./WHY-WORKERS-PAID.md). |
| "Identity: Not approved yet" or zero shares | The connected wallet has no KYC pass and/or no indexed position in the selected pool. Use `investor-1` on the active `CCZG4PSQ…` pool. See §6a. |
| "Verify identity" button on a new wallet | Persona credentials are still pending. Use `investor-1`, whose KYC is already `passed`. Do not click this button live. |
| Varial says wrong account / wrong network | Use **Switch account** in the page's top-right menu or pick the account inside Varial. Confirm Testnet. |
| A signing popup you did not expect | Cancel it. Only approve transactions you just triggered with a clear button label. |
| Error `#106` / `#109` | Tenor outside 30–90 days, or a pool limit. Do not demo this; it belongs to the originator flow. |

**Never**: paste a secret key anywhere, use mainnet, use real funds, paste a contract address
into a field, or share screenshots that show a seed phrase.

---

## 7. Fallback if something breaks live

1. **Do not retry-loop.** Switch to the recorded material.
2. Proof on disk (in this repo):
   - `demo/dry-run.log` — recorded end-to-end run
   - `demo/acceptance-sheet.csv` — independent spreadsheet reconciliation
   - `docs/ACCEPTANCE.md` — the nine acceptance criteria
   - `docs/TESTNET-DEPLOYMENT.md` — contract addresses and transaction hashes
3. Live read-only endpoints for a calm "what the system currently says" view:
   - `https://audacity-api.trucki.workers.dev/invoices`
   - `https://audacity-api.trucki.workers.dev/pools`
   - `https://audacity-api.trucki.workers.dev/epochs?pool=CCZG4PSQAAXHBEJSPQWVXJ7SIK46WHL7WW6ZLW6CGSSW3LKQE3VF5CXA`
   - `https://audacity-api.trucki.workers.dev/vaults?pool=CCZG4PSQAAXHBEJSPQWVXJ7SIK46WHL7WW6ZLW6CGSSW3LKQE3VF5CXA`
   - `https://audacity-api.trucki.workers.dev/positions?pool=CCZG4PSQAAXHBEJSPQWVXJ7SIK46WHL7WW6ZLW6CGSSW3LKQE3VF5CXA&wallet=GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF`
   - `https://audacity-api.trucki.workers.dev/kyc/GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF`
4. Say plainly: "The live link is having a moment; here is the recorded run and the onchain
   proof." Honesty lands better than a shaky retry.

---

## 8. One-sentence version if you forget everything else

> "Open the investor app, connect `investor-1` in Varial on Testnet, show the share positions
> and receipt tokens, invest 100 USDT with a wallet signature, show the pending request and
> the tx link in Stellar Expert, then cancel a cash-out request — and never ask anyone for an
> address or a key."

---

## 9. What the repo owner still owes you

- The `investor-1` secret key, shared securely (or a different pre-seeded investor wallet).
- Confirmation that Workers is on the **Paid** plan and `/health` lag stays in the tens, not hundreds.
- Persona sandbox credentials, if the demo needs to show a brand-new identity check.
- A short walkthrough of this runbook the day before the pitch.
