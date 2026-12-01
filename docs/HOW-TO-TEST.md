# How to test this — explained simply

*A plain-language walkthrough for anyone on the team. No blockchain knowledge needed.*

> **Live demo?** The screens below are the local development versions. For the live
> `*.trucki.workers.dev` stack and the investor presentation, use
> [DEMO-HANDOFF.md](./DEMO-HANDOFF.md) instead.

## The big idea of testing

You don't need to understand the code. You just watch a story play out:

> Someone puts money in a pot → a trucker sells a bill to the pot → time passes → the customer pays → the pot splits the money → everyone can see what happened.

If that story shows up correctly on the screens and in the public list, the system works.

There are three ways to watch it:

1. **Look at the screens** (the apps).
2. **Press the buttons** with a wallet connected.
3. **Ask the waiter** (API) what it recorded.

All three are already running on your machine in practice mode.

## What is running right now

| Screen | Address | Who uses it |
| --- | --- | --- |
| Public page | `http://localhost:3000` | Anyone |
| Admin console | `http://localhost:3011` | The team running the pot |
| Originator app | `http://localhost:3012` | The trucker |
| Investor app | `http://localhost:3013` | People putting money in |
| The waiter (API) | `http://localhost:3001` | The apps talk to this |

There is also a **practice blockchain** running locally, a **copy machine** that copies everything from the blockchain into a fast list, and an **alarm clock** that checks for late bills.

Port `3001` is the **API**, not a website. Opening it in a browser shows JSON, not a page. Try `http://localhost:3001/health` or `/pools`, `/invoices`, `/epochs`.

## The characters and what each one does

### You, the tester

You don't need an account to start. Open the **public page** and just look. To press buttons that change the blockchain, you need the **Varial wallet** (the Stellar wallet built by the Stellar Development Foundation — formerly called Freighter).

Install it from `varialwallet.com`, create a practice wallet, and fund it with practice money on the local network.

Each app has a **Switch account** button next to the connected address. It drops the site's wallet grant and asks Varial again, so you can pick the originator, ops or investor test account without leaving the page. If your Varial build remembers the active account instead of asking, choose the account inside the extension — the app notices and updates automatically.

### The public viewer (no login)

1. Open `http://localhost:3000`.
2. You see four numbers: pools, invoices, funded, late/defaulted.
3. Below that: each originator's track record — how many bills sold, paid, late.
4. Below that: pools and recent invoices with status badges.

**Pass test:** you see numbers and tables, not an error saying the API is unavailable.

### The ops person (team running the pot)

Open `http://localhost:3011`.

The page is split into small cards, each with only the fields that action needs:

- **Invoices to review** — registered and verified bills, each with a **Verify invoice** button. Use *Show all invoices* for the full history.
- **Exchange rate** — the live NGN/USDT rate fills itself and refreshes every minute. You can type a custom rate, then press *Use live rate again*. *Pause live updates* stops the timer.
- **Whitelist wallets** — type investor addresses, comma-separated. This says "these people passed identity checks and may join the pot."
- **Close epoch** — the monthly settle day. Pending requests are priced and done.
- **Risk and repayments** — select an invoice from the table, then flag it late/default or post the USDT received from the shipper in human amounts.
- **Admin multisig** — pause, upgrade, migrate and pool parameters need two admin keys.

**Pass test:** after pressing a button you get a message like "Close epoch submitted" with a transaction hash. Your wallet signed it and the blockchain accepted it.

#### Verify an invoice, step by step

This is the hand-off between the trucker and ops. Like the user is five:

1. The trucker registers a bill. It is now a **registered** invoice — the pot has not paid for it yet.
2. In *Invoices to review*, find the bill and press **Verify invoice** on its row. No invoice ID typing.
3. The rate in the *Exchange rate* card is already filled from a live source (TLT Nigerian P2P mid, with CoinGecko and Coinbase as backups) and refreshes every minute. Ops can type a custom rate, then press *Use live rate again*.
4. The wallet must be the **ops key** (`GB42CYCD6T3N…` on testnet), not the trucker's key and not the 2-of-3 admin account. Import that test key into Varial first (locally: `stellar keys show ops`; never paste a secret into chat).
5. The bill becomes **verified** and gets its USDT face value. Now the trucker can press *Fund invoice* in their app.

What can go wrong: wrong wallet in Varial (the message tells you to switch), an invoice that is not in *Registered* state, or a rate of zero.

**Pass test:** invoice 15 was verified on testnet with rate 1442 in transaction `d6533c8d…`; the onchain invoice shows `status: Verified`.

#### The big admin buttons (two signatures)

Some buttons are too important for one person: pause, upgrade, migrate and pool parameters. Like the user is five: **two grown-ups must turn their keys before the door opens.** In the *Admin multisig (two signatures)* card:

1. Choose the contract and action, then press **Build transaction** — this makes a permission slip that says who is allowed to act.
2. Press **Sign with first key** while the first admin account is active in Varial.
3. Press **Switch and sign with second key**; pick the second admin account in the Varial popup.
4. Press **Combine and submit** — the two key turns are glued together and sent.

For *Edit pool parameters*, press **Load current config** first, change the numbers you need, then follow the four steps. Verified on testnet with pause, unpause and a no-op parameter update.

Funding has its own guards. The pool only funds invoices with a tenor between its configured minimum and maximum (30–90 days on testnet), and only when liquidity, concentration cap and junior ratio pass. Old test invoices used a 3-day tenor and now show a disabled Fund button with the reason. Contract error codes are translated into plain language in the UI (`#106` invalid config/tenor, `#109` limit exceeded, etc.).

Like the user is five: the bill needs at least a month to be paid, and the pot has two piggy banks — the safe one and the brave one that takes the first bump. The brave one must always hold at least 15 out of every 100 coins in the pot. It dipped to just under that, so we poured more coins into the brave jar from the investor test wallet and had ops do a month-end tidy-up (`close_epoch`). The jar is now at about 15.6%, so invoice 18 (`TRK-FUND-1`) is ready to fund.

### The trucker (called the originator)

Open `http://localhost:3012`.

1. **See my invoices** — registered, verified, funded or repaid, with the pool each bill belongs to.
2. **Your pool is chosen for you** — the form uses the pool assigned to this originator. *Advanced — choose a pool* is only for multi-pool testing.
3. **Customer and amount** — enter the company that owes the bill and the naira amount.
4. **Invoice reference** — a valid reference is generated for you; edit it only if the document has its own reference.
5. **Payment window** — choose 30, 45, 60 or 90 days; the app works out the dates. The pool only buys bills in this range.
6. **Register a document hash** — a fingerprint of the invoice PDF. The API stores the fingerprint, not the document.
7. **Register invoice** — the bill now exists in the public notebook.
8. **Fund** — once ops verified the papers, use the Fund button on that invoice's row in *My invoices*. The trucker gets the USDT advance. The funding button is deliberately not in the *Submit an invoice* form: that form is only for creating a new bill.

**Pass test:** the invoice status changes and the public page reflects it.

### The investor

Open `http://localhost:3013`.

1. **Check your status** — the page shows your wallet and KYC status at the top.
2. **Choose a pool and a share type** — *Safe share (Senior)* is steadier; *Riskier share (Junior)* takes losses first but can earn more.
3. **Invest USDT** — enter a human amount like `1000.50`. USDT moves into the pot now; shares are issued only at the next epoch close.
4. **Wait for close epoch** — ops presses the button on the admin screen.
5. **Request cash-out** — enter the number of shares you want to sell; it settles at the next epoch close. Amounts are in shares, not USDT.
6. **Cancel request** — press the button on a pending request row if you change your mind before settle day.

**Pass test:** after close epoch, the epoch history shows new pool value, tranche values and share prices, and *Your position* shows your shares.

### The alarm clock (keeper)

You don't click anything. It wakes up and says:

- "This bill is more than 30 days overdue — mark it late."
- "This one is more than 90 days overdue — write it off."
- "These open bills need their storage memory topped up."

**Pass test:** overdue bills change status without anyone touching them, and new funding is blocked while too many bills are late.

## How a button press actually works

1. You press a button in an app.
2. The app asks the **waiter** (API) to prepare a transaction. The waiter does **not** sign anything and has no keys.
3. Your **Varial wallet** asks you to approve. You sign, like signing a cheque.
4. The signed instruction goes to the practice blockchain.
5. The **copy machine** sees what happened and updates the fast list.
6. The screens read the fast list again — refresh to see changes.

Nobody on our side can move your money. That's the whole point.

## A 10-minute test you can do now

1. Open the **public page** — see the current state.
2. Install **Varial** in your browser and create a practice wallet.
3. Fund that wallet with practice money.
4. Get the wallet address marked as KYC-passed (ops or the webhook).
5. In **admin**, whitelist that address and press **Close epoch**.
6. In **investor**, connect the wallet and request a deposit.
7. Back in **admin**, press **Close epoch** again.
8. Refresh the **investor** page — epoch history should show new numbers.
9. Open the **public page** — numbers should match.
10. Press **Mark late** on a funded invoice and try to fund another — it should be blocked.

## Three honest caveats

- This is **practice mode**: fake money, local blockchain. Nothing here can lose real value.
- Money-changing buttons need the Varial extension. Without it you can still test all reading flows, or use `curl` against `http://localhost:3001` to see what the apps see.
- Varial must be on the **same network** as the API. The local API uses the practice network (`Standalone Network ; February 2017`); a wallet set to Testnet cannot sign for it. Set Varial to the local network, or point the API at Testnet before signing.
- The local database currently contains **sample data from tests**. The contract address pre-filled in the apps (`CPOOL`) is not a deployed contract. To use a transaction button, deploy the contracts and paste the real pool contract address into the *Pool contract* field.

## If a page says "This page couldn't load"

The local screens are served from a production build. If `pnpm build` runs while they are open, the browser can still ask for old JavaScript files that no longer exist, and the page breaks with a 500 on a `/_next/static/chunks/...` request.

The fix is to restart the Next apps (the API and practice chain do not need restarting):

```sh
for app in public admin originator investor; do pnpm --filter @audacity/$app start & done; wait
```

Check with `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3011` — you want `200`.

## One sentence for the team

> "Open the four screens; the public one shows the story, the other three let each character play their part, and every button asks your Varial wallet to approve before anything is written down."
