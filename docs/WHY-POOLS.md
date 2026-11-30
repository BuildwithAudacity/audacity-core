# Why invoices share a pool

## Short answer

We **could** create a new pool for every invoice, but it would break the product's purpose. A pool is not just a container for money — it is the thing that spreads risk, recycles capital, and produces one share price for investors. One invoice per pool would turn each investment into a single, isolated loan with its own accounting, its own epoch, and its own admin setup.

## Why one pool for many invoices

1. **Investors fund a strategy, not a single loan.** People deposit USDT into a pool once and receive shares. Those shares represent a slice of *all* the invoices the pool funds. With a pool per invoice, an investor would have to choose and fund each invoice separately, and their money would be stuck in that one outcome.

2. **Risk is spread.** A pool holds many invoices from different shippers. If one shipper pays late or defaults, the loss is absorbed by the pool's waterfall — junior tranche first, then senior — and diluted across all invoices. One bad invoice should not wipe out one investor's entire deposit.

3. **One clock, one share price.** Deposits, withdrawals and repayments settle at **epoch close**. The pool recalculates senior and junior share prices once per epoch. With a pool per invoice, each invoice would need its own epoch close, its own price, and its own set of investor requests — hundreds of tiny ledgers to reconcile.

4. **Capital gets reused.** An invoice is funded, repaid, and the cash returns to the pool. That same cash funds the next invoice. This is what makes the model efficient. A per-invoice pool would sit mostly idle or have to be created and retired for every invoice.

5. **Portfolio limits work at pool level.** The pool enforces a concentration cap per shipper, a minimum junior ratio, tenor limits and a whitelist. These rules only make sense across a *collection* of invoices. A single-invoice pool cannot enforce diversification.

6. **Ops cost stays sane.** Every pool needs configuration, role assignments, a whitelist, keeper TTL maintenance, and upgrades through the 2-of-3 multisig. Creating that for every invoice would be slow, expensive and error-prone.

7. **Investor UX stays simple.** One position, one tranche balance, one request list, one epoch history. Per-invoice pools would mean dozens of positions and cash-out requests for the same investor.

In short: the **chain is the source of truth**, and the pool is the accounting unit. Invoices are the assets inside it. Keeping many invoices in one pool is what makes the returns, the risk and the operations workable.

## Explain it like I'm 5

Imagine you and your friends put your pocket money into **one big piggy bank**.

The piggy bank lends money to lots of people who are delivering boxes. Most people pay back. One person forgets. Because everybody's money is in the same piggy bank, losing a little from one person doesn't hurt any one friend very much — the loss is shared.

Every Friday you open the piggy bank together, count what came back, and write down how many "shares" each friend owns. Then you can use the same money again for next week's deliveries.

Now imagine instead that **every single delivery got its own tiny piggy bank**. You would need 100 piggy banks, 100 names, 100 counts every Friday, and you would have to decide which tiny bank to put each coin into. If one delivery went bad, that whole tiny bank would be empty — and the friend who put money there would lose everything.

That is why we use **one piggy bank for many deliveries**. It is simpler, safer, and the money keeps going around.
