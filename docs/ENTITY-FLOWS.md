# Who does what — entity flows

*A plain-language reference for the team. No blockchain knowledge needed.*

The system has four human roles and a few helper services. The contracts enforce the rules; the apps are just windows into those rules.

| Who | What they do |
| --- | --- |
| **Trucker / seller (Trucki)** | Did the work and holds an unpaid naira invoice. Does not use the app. |
| **Originator (AudaCity SPV)** | Uploads invoice documents, registers the invoice onchain, later asks the pool to fund it, holds the junior/first-loss slice. |
| **Ops** | Checks the documents, confirms with the shipper, records the NGN/USDT rate, posts repayments, closes epochs. |
| **Shipper** | The company that owes the money. Never uses the app; just pays a bank account later. |
| **Investor** | Puts USDT into the senior tranche and receives shares at epoch close. |
| **Public viewer** | Reads the track record. No login. |

---

## Who creates invoices?

The **originator** creates invoices. In the pilot that is the AudaCity SPV, with Trucki as the seller.

The onchain "create invoice" step is the originator calling the registry with:

- which pool it belongs to,
- seller name (`Trucki`),
- shipper id,
- invoice number,
- naira face value,
- issue and due dates,
- a SHA-256 fingerprint of the documents.

Ops then **verifies** the invoice from the admin console and fixes the exchange rate. The console offers a live NGN/USDT rate fetched by the API (TLT Nigerian P2P mid, with CoinGecko and Coinbase as backups); ops reviews it and signs the integer rate they choose with the **ops key** (`OPS_ADDRESS` from `/config`). Only after that can the originator **fund** it. Pause, parameter changes and upgrades are different: they require the 2-of-3 admin multisig, not the ops key.

So the sequence is:

```text
originator uploads documents -> API computes and stores SHA-256 fingerprint
originator registers invoice onchain
ops verifies documents and posts NGN/USDT rate
originator funds invoice -> advance goes to seller payout address
shipper pays bank account -> ops posts repayment onchain
```

---

## Investor actions, one by one

### Step 1 — Connect wallet

Press **Connect Varial wallet**. The app asks Varial for your address.

Nothing happens onchain yet. No money moves, no transaction is signed.

### Step 2 — Check KYC

Press **Check KYC**.

The app asks the API: *"has this wallet passed identity checks?"* The API answers `passed` or `no KYC record`.

Still nothing onchain. Ops also has to whitelist your wallet before you can deposit.

### Step 3 — Request a deposit

Choose **senior** or **junior**, enter an amount, press **Request deposit**.

1. The app asks the API to build an unsigned transaction.
2. Varial asks you to approve it.
3. The signed transaction goes to the chain.
4. The pool takes your USDT out of your wallet and holds it.
5. The pool records a **pending request**.

Important: **you do not get shares yet**. Your wallet balance went down, but no new token appeared. That is deliberate — shares are only priced at month-end, called the **epoch close**.

### Step 4 — Epoch close

Ops presses **Close epoch**.

1. The pool counts incoming deposits.
2. It works out the new share price.
3. It mints senior or junior vault shares to you at that price.
4. Your position is recorded onchain and copied into the indexer.

Your investor page now shows your shares and the current price.

### Step 5 — Request a withdrawal

Enter how many shares you want out, press **Request withdrawal**.

1. The request is queued.
2. Those shares are **locked** — you cannot request them twice.
3. Nothing is paid yet. The pool may not have enough free cash, because the money is out on invoices.

### Step 6 — Cancel a request

If you change your mind **before** epoch close, press **Cancel request**.

- For a deposit: your USDT is sent back.
- For a withdrawal: your shares are unlocked.

After epoch close you cannot cancel — the request is already settled.

### Step 7 — Epoch close again

Ops closes the next epoch.

1. The pool pays withdrawals **oldest first** from free cash.
2. If cash is short, your request is **partially filled** and the rest rolls over automatically.
3. The pool burns the shares it paid for and sends USDT back to your wallet.

### Step 8 — View your position

Refresh the investor or public page. The indexer copied the new events and shows your shares, prices, statements and the pool's track record.

---

## What is guaranteed

- The backend never holds your key — you sign in Varial every time.
- A non-whitelisted wallet cannot deposit; the chain rejects it.
- Deposits and withdrawals are never instant; they only settle at epoch close.
- If the pool is paused, new deposits and funding stop, but repayments and free-cash withdrawals still work.

## Concrete testnet example

Investor-1 deposited 600,000 USDT at price 1.00, saw the price rise to 1.0082191 at the next epoch, and later queued 100,000 shares for withdrawal at 1.0165059.
