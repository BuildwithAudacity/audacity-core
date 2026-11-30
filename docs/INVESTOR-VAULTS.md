# The investor vault system

## What the vaults are

Each pool has **two share tokens**, held in two small contracts called vaults:

- **Senior vault** — the "safer" share. It targets a steadier return and is protected first.
- **Junior vault** — the "riskier" share. It takes losses first and can earn more.

The vault contracts are simple share ledgers. Only the pool can mint or burn their tokens, and transfers are gated by ops-managed allowlists (KYC + whitelist). The pool contract owns the accounting; the vaults just record who owns how many shares.

## How an investor gets shares

1. The investor connects a Varial wallet and passes KYC. Ops whitelists that wallet on the vaults.
2. The investor submits a **deposit request** in USDT and chooses Senior or Junior.
3. Nothing is issued yet. The USDT is held in escrow.
4. Ops closes an **epoch**. At that moment the pool:
   - accrues income from repayments and applies any write-downs from defaults,
   - accrues the senior target yield (capped so it cannot exceed the pool's value),
   - calculates the pool's total value and splits it into senior value and junior value,
   - sets each tranche's **share price** = tranche value ÷ shares outstanding,
   - mints new shares to each pending depositor at that price.

So shares always appear **at the next epoch close**, never instantly.

## How cash-out works

1. The investor requests a withdrawal in shares.
2. At the next epoch close, the pool burns those shares and pays USDT from **free cash**.
3. If there isn't enough free cash, or a junior withdrawal would break the minimum junior ratio, the request stays open — partially filled or pending — and carries into the next epoch.

Withdrawals settle oldest first. Deposits settle before withdrawals in the same epoch.

## Why prices move

Pool value changes when invoices are funded, repaid, marked late or written down. Senior yield accrues each epoch. Junior absorbs losses before senior. That means share prices are recalculated every epoch and can go up or down — they are not fixed $1 tokens.

The indexer watches vault mint/burn events, which is why the investor app can show your positions after an epoch settles even though the transaction that created them happened earlier.

## Explain it like I'm 5

There are **two piggy banks** with different coloured tickets: blue tickets (safer) and red tickets (riskier).

You put coins into a jar and say which colour you want. You don't get tickets straight away. Every Friday, a grown-up opens the jar, counts everything, and writes a price on each colour. Then they give you tickets at that week's price.

When the delivery people pay back, the jar has more coins, so each ticket becomes worth a little more. If someone doesn't pay, the **red tickets lose first** — that's why red can earn more but is riskier.

If you want your coins back, you ask on Friday. The grown-up gives you coins only if there are enough spare coins in the jar. If not, you stay in the queue until next Friday.

That's it: put coins in, wait for Friday, get tickets; wait for Friday again to leave.
