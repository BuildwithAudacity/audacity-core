# Demo handoff — investor app is the main stage

This is the runbook for the teammate who will **present** the project. It assumes no prior
knowledge of the code. Everything below is on the **live testnet stack**, not localhost.

The demo is investor-first. The audience should leave with one idea:

> "A trucker's invoice becomes a Stellar pool. Investors put USDT in, the trucker gets an
> advance, and everyone can see what happened. No one pastes a contract address and no one
> on our team holds the investor's key."

Allow **20 minutes of setup** and **4 minutes on stage**.

---

## 0. One-page day-of checklist

- [ ] Laptop + Chrome/Edge, clean profile or incognito.
- [ ] Varial installed, set to **Testnet**, `investor-1` imported.
- [ ] Bookmarks open: Investor (main), Public, Admin, `/health`.
- [ ] `/health` shows `ok` and lag in the **tens**, not hundreds.
- [ ] Investor app loads with no error banner; connect `investor-1`; pool shows **freight-pool-i (`CCZG4PSQ…`)** by default.
- [ ] Confirm: **Safe 500,000**, **Riskier ≈ 40,076**, **SR + JR tokens**, **Whitelisted**, **KYC passed**.
- [ ] Screenshots and `demo/dry-run.log` ready as fallback.
- [ ] Do **not** click "Verify identity", sign with an admin key, or use real funds on stage.

---

## 1. What you need before you start

| Need | What to use | Notes |
| --- | --- | --- |
| Laptop with Chrome or Edge | Your own browser | Clean profile/incognito avoids stale wallet sessions. |
| Varial wallet extension | `varialwallet.com` | This is the Stellar wallet used by all apps. Signing happens here; our backend never holds a key. |
| Demo investor key | Import **`investor-1`** | Address `GBV6R4DW…ZW6PF`. Already has testnet XLM, mock USDT, KYC `passed`, and is whitelisted. |
| Secret key | Ask repo owner securely | Export with `stellar keys secret investor-1`. Never paste it in chat, docs or screenshots. |
| Varial network | **Testnet** | Passphrase `Test SDF Network ; September 2015`. Wrong network = no signing. |
| Backup | Screenshots + recorded run | See §7. Use it if the network or wallet fails live. |

**Do not create a fresh wallet for the stage demo.** A new wallet needs XLM, a mock-USDT
trustline, mock USDT, KYC **and** pool whitelisting. Persona sandbox credentials are configured
and the KYC template is deployed; `/kyc/start` was verified live. For the live demo, still use
`investor-1` so nothing depends on the webhook arriving on time. Live testers can onboard
themselves with the **Get test USDT** button — see §5a.

### Test identities (for recognition only — never type these into the UI)

| Role | Address | Where it is used |
| --- | --- | --- |
| Investor (demo) | `GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF` | Investor app — import this one |
| Originator | `GAIUDJPZAUIUK6TQ3URMIEOFH7YPK6APMYBK3SVF32C2OOUFNDQOLZQ2` | Originator app cameo |
| Ops | `GB42CYCD6T3NBODLN2HSXZAYNBFOSGDXAHYANT33UUWVEFTEB5HODTPZ` | Admin app cameo |
| Active pool | `CCZG4PSQ…` | The app opens here by default |

The apps read all addresses from `/config`. These are only so you can recognise the right
account in Varial.

---

## 2. Live URLs (bookmark these)

| What | URL |
| --- | --- |
| **Investor app — main stage** | `https://investor.audacitydao.com` |
| Public track record | `https://public.audacitydao.com` |
| Originator app | `https://originator.audacitydao.com` |
| Admin console | `https://admin.audacitydao.com` |
| API health | `https://api.audacitydao.com/health` |
| API config | `https://api.audacitydao.com/config` |

Explorer for proof: `https://stellar.expert/explorer/testnet`

---

## 3. 60-second preflight

1. Open `/health`. You want `"status":"ok"` and `lag` in the **tens**. A small lag is normal
   because the indexer runs once a minute. Hundreds means it is behind.
2. Open the investor app. No red banner: "Indexer API unavailable" / "Data unavailable".
3. Connect `investor-1`. The pool selector should show **freight-pool-i (`CCZG4PSQ…`)** by default.
4. Confirm on screen:
   - Hero card: pool value around **$857K**, senior price **1.0333**, riskier price **0.5584**,
     **Whitelisted**, next epoch estimated ~26 days, target 10%, floor 15%, live FX rate.
   - Stat band: **Pending requests** first, then Safe **500,000**, Riskier **40,076.01**,
     Last epoch value. A separator divides the money value from the others.
   - Track record: 23 funded, 3 repaid, 1 late, 1 defaulted.
   - Waterfall bar beside it: "Illustration from invoice TRK-102…".
   - **Your position** and **Your share tokens** with SR and JR rows.
5. Have a Varial popup ready — first signing can take a few seconds.

If step 2 or 3 fails, stop and use §7. Do not retry-loop in front of an audience.

---

## 4. The 4-minute investor demo — what to click and say

### 0:00–0:30 — The idea (no screen)

> "Freight companies wait 30–90 days to be paid. Audacity turns those invoices into a Stellar
> pool. Investors provide USDT, the trucker gets an advance, and the customer's repayment
> flows back. No one using the app ever sees a contract address."

### 0:30–1:15 — Hero, stat band, next step

Open the investor app. Point out, in order:

- The **sidebar** — one design system across all four apps.
- The **hero** — one sentence and the live pool summary. The small ⓘ beside **Move money**
  explains that deposits go in now and shares are issued at epoch close.
- The **stat band** — Pending requests, Safe shares, Riskier shares, Last epoch value.

Say:

> "Safe shares are steadier. Riskier shares take losses first but can earn more. The numbers
> are live from the pool, not typed in by us."

### 1:15–1:45 — Track record and the waterfall bar

Show the **Track record, bad days included** table and the bar beside it.

- Counts are live from indexed invoices.
- The bar is an **illustration** using a real repaid invoice and the live pool settings:
  principal, pool income, servicing, protocol, holdback.

Say:

> "The pool is made whole before anyone else is paid. That is the promise to investors."

### 1:45–2:45 — Move money, position and receipt tokens

- **Move money** uses tabs: Invest USDT / Request cash-out. Only one primary action shows at a
  time; the form fields have generous spacing.
- **Invest USDT**: leave **Safe share (Senior)** selected, set amount to `100`, click
  **Invest USDT**, approve in Varial.
- Show the **View transaction** link and open it in Stellar Expert.
- Scroll to **Your position** and **Your share tokens**. Show SR and JR balances and click a
  receipt-contract link to open the contract in Stellar Expert.

Say:

> "The USDT is in the pool now; the shares are issued at the next epoch close. The receipt
> tokens live in the investor's own wallet — our backend never holds a key."

Do **not** run "close epoch" from the investor app. Only ops does that, from Admin.

### 2:45–3:30 — Cash-out and cancel

- Switch the **Move money** tab to **Request cash-out**.
- Enter `100` shares, click **Request cash-out**, approve in Varial.
- Show the new row under **Pending requests** (now its own card under **Activity and history**).
- Click **Cancel request** on that row, approve, and show it change/disappear.

Say:

> "Requests only settle at epoch close. Until then, the investor stays in control."

### 3:30–4:00 — Public proof and honesty

Open the Public app in a second tab. Show headline numbers and invoice/pool tables.

> "Same pool, seen by anyone — no login. The indexer rebuilds these tables from onchain events."

Then state the boundaries:

> "Testnet with demo keys. Mock USDT. The FX rate is a suggestion ops confirms. Documents are
> hashes only for now. External audit and production keys are still outstanding."

---

## 5. Optional 30-second cameo (only if asked)

- **Originator**: "My invoices" table — 24 invoices and statuses. Don't register a new invoice live.
- **Admin**: review queue, **Collections and defaults** with real due dates, **Requests waiting**
  under **Close the epoch**, and the KYC/whitelist table with real onchain state. Don't sign an
  ops or multisig action live. Ops buttons are disabled when the wrong wallet is connected.

Keep the focus on the investor app. The investor flow is the story.

---

## 5a. Onboarding a live tester (after the demo, once the faucet is deployed)

A tester uses their **own** wallet in desktop Varial on **Testnet**. Mobile wallets cannot sign,
so desktop is required. The investor app's **Get test USDT** button does three things in order:

1. **Funds XLM** with friendbot if the account does not exist yet (funding only — no keys held).
2. **Builds a mock-USDT trustline** and asks the tester to approve it in Varial. This step cannot
   be automated: only the wallet owner can sign. Without the trustline the token mint fails.
3. **Mints 5,000 mock USDT** once per wallet. A second click is capped and says the wallet
   already received its test USDT. The balance refreshes on screen.

Then the real gates still apply:

- Click **Verify identity** to open the Persona sandbox KYC flow and wait for the signed webhook.
- Ask ops/admin to whitelist the wallet for the chosen pool in **Admin → KYC / whitelist**.
- Only then can the tester invest. The mint gave them test tokens, not permission.

The faucet holds only a dedicated **testnet mock-USDT issuer key** and only mints that one test
asset. It never holds a user, ops or admin key. Do not present the faucet as a production feature.

**Status right now:** the faucet is local-only and has **not** been deployed. The live investor app
does not show the button yet. Deploy `audacity-faucet` and the API with the faucet secrets first
(see [DEPLOYMENT.md](./DEPLOYMENT.md)).

## 6. Why a wallet can show zero position or one token

- Tokens are **minted at epoch close**, not when you press Invest. A fresh deposit appears as a
  **pending request** until ops closes an epoch, then the indexer updates the position.
  After you submit a transaction, the API triggers a background indexer catch-up, so the new
  pending row appears within seconds — the app polls briefly and updates it automatically.
- "Your share tokens" lists the **vault contracts for the selected pool**, with the balance
  looked up for the connected wallet. Freight pool shows **SR + JR**; second-asset pool shows
  **SR only**.
- Positions are **per pool and per wallet**. `investor-1` has 500,000 SR + ~40,076 JR in
  `CCZG4PSQ…`, and 11,000 SR in `CCUGFH3S…`. The app opens on the freight pool by default.
- The receipt tokens are real Soroban token contracts. Stellar Expert's account view does **not**
  list SR/JR balances, but the contract link and the `close_epoch` transaction are onchain proof.
  You can also read the balance with the contract's `balance` method.

---

## 7. Things that can look wrong but are not

| What you see | What to do |
| --- | --- |
| An "Old" pool option | Ignore it. Use `CCZG4PSQ…`. It is kept for history only. |
| "Indexer: N ledgers behind" | Tens are normal; hundreds means behind. If it keeps growing, tell the repo owner. |
| "Identity: Not approved yet" or zero shares | Wrong wallet or wrong pool. Use `investor-1` on `CCZG4PSQ…`. |
| "Verify identity" button | Persona credentials are set but the template still needs deploying to Sandbox. Don't click live. |
| "Next epoch" shows an estimate | `close_epoch` is triggered by ops, not a timer. The UI says so. |
| Wrong wallet / wrong network in Varial | Use **Switch account** in the top bar and confirm Testnet. |
| Unexpected signing popup | Cancel it. Only approve what you just triggered. |

**Never**: paste a secret key, use mainnet, use real funds, paste a contract address into a
field, or share a screenshot showing a seed phrase.

---

## 8. Fallback if something breaks live

1. **Do not retry-loop.** Switch to recorded material.
2. Proof on disk: `demo/dry-run.log`, `demo/acceptance-sheet.csv`, `docs/ACCEPTANCE.md`,
   `docs/TESTNET-DEPLOYMENT.md`.
3. Calm read-only endpoints:
   - `/invoices`, `/pools`, `/epochs?pool=CCZG4PSQ…`,
     `/vaults?pool=CCZG4PSQ…`,
     `/positions?pool=CCZG4PSQ…&wallet=GBV6R4DW…`,
     `/kyc/GBV6R4DW…`
4. Say: "The live link is having a moment; here is the recorded run and the onchain proof."

---

## 9. One-sentence version if you forget everything else

> "Open the investor app, connect `investor-1` on Testnet, show the hero and stat band, the
> track record and waterfall, invest 100 USDT with a wallet signature, show the tx in Stellar
> Expert, then request and cancel a cash-out — and never ask anyone for an address or a key."

---

## 10. What the repo owner still owes you

- The `investor-1` secret key, shared securely.
- Confirmation that Workers is on the **Paid** plan and lag stays in the tens.
- Completion of the Persona template deployment to Sandbox (a Persona Admin is handling it).
- A short walkthrough of this runbook the day before the pitch.
- **After** the pitch: deploy the faucet and updated API so live testers see **Get test USDT**,
  then whitelist each tester in Admin once their KYC webhook returns `passed`.
