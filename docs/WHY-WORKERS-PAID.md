# Why the indexer needs Workers Paid (explained simply)

## The 30-second version

Every minute, a small Worker reads new events from Stellar and copies them into our
Postgres tables. On the Free plan Cloudflare allows **10 milliseconds of actual CPU work**
per minute. Our job needs about **2,049 milliseconds** — roughly **205 times more** — so
Cloudflare stops it before it finishes. Paid gives us **5 minutes** (default 30 seconds),
so the same job fits easily. No code change is needed.

## The story, like we're five

Imagine a clerk whose job is to keep a tidy spreadsheet of everything that happens on the
Stellar testnet.

Every minute the alarm rings and the clerk:

1. checks the bookmark to see which page they stopped on;
2. walks to the big ledger book and reads the new pages;
3. **translates** the ledger's secret shorthand into ordinary words;
4. occasionally **phones a helper** to fill in missing invoice details;
5. writes the results into the spreadsheet;
6. moves the bookmark to the new page.

Steps 1, 3, 4, 5 and 6 are **brain work**. Cloudflare measures only brain work and calls it
`cpuTimeMs`. Waiting in line at the ledger (network calls) is **not** counted — that's
`wallTimeMs`.

Our alarm clock fired at 10ms of brain work. The clerk needed 2,049ms. So Cloudflare pulled
the plug mid-sentence:

```text
outcome: exceededCpu
cpuTimeMs: 2049
wallTimeMs: 90135
schedule: */1 * * * *
```

The 90 seconds on the clock were mostly **waiting** for the ledger and the phone. The
2 seconds were the translating and writing. That is why making the network faster would
not help — the translating itself is too much for a 10ms allowance.

## Why the bookmark never moves

The clerk only moves the bookmark **at the very end**, after writing everything down.
Because Cloudflare stops them at 10ms, the bookmark never gets saved. The next minute the
alarm rings and they start from the **same old page** and get stopped again.

That is why `/health` showed the gap growing: 94 → 420 → 616 → 658 ledgers behind. The
code is not broken. The job simply never gets to the finish line, so no progress is
recorded.

## The numbers side by side

| | Free plan | What our job needs | Paid plan |
| --- | --- | --- | --- |
| CPU per Cron run | **10 ms** | **2,049 ms** | 30 s default, up to **5 min** |
| Waiting time on the clock | counts separately | 90,135 ms | 15 min wall-clock max |
| Network calls per run | 50 | many pages | 10,000 |

A blink takes about 100–400ms. Free gives us **one tenth of a blink**. The job needs about
**20 blinks** of real work.

## Why paying $5/month is the right fix

1. **It is the same job.** The indexer already works — we proved it by running the exact
   same code against the same database from a laptop. Only the CPU budget changed.
2. **The margin is huge.** 2 seconds fits into the Paid default 30 seconds about 15 times
   over, so there is room for the lag to drain and for testnet traffic to grow.
3. **No code rewrite.** The alternative is chopping the job into many tiny Cron alarms and
   carefully saving a bookmark after each crumb. That is more moving parts, slower catch-up,
   and more engineer time than a $5/month plan.
4. **Other hosted indexers do not remove the work.** They would still need us to decode our
   contract events into invoices, epochs and positions. That translating is the 2 seconds.

## What we did after the upgrade (and what to check)

We **did redeploy** the indexer once after the plan change, with an explicit CPU budget in
`services/indexer/cloudflare.config.ts`:

```ts
limits: { cpuMs: 300000 } // cf/config uses camelCase, not cpu_ms
```

That removes any doubt about the Worker inheriting the old 10 ms budget. Verify with:

```sh
cf workers versions get latest --worker audacity-indexer
```

You should see `"limits": { "cpu_ms": 300000 }`.

We also **disabled Hyperdrive query caching** on `audacity-neon`. Hyperdrive caches SELECT
results and does not invalidate them when the indexer writes, so `/health` briefly reported
an old cursor even while the database was moving. Financial reads must be fresh:

```sh
cf hyperdrive edit 3ab6ddc108d74b72988d22fbb7ace9d4 --caching-disabled true
```

Watch the backlog drain:

```sh
curl https://audacity-api.trucki.workers.dev/health
```

Lag fell from ~1,100 to the low tens after the redeploy and stays there. Because the Cron
runs once a minute while new ledgers keep closing, a lag of 10–30 is normal — hundreds means
it is behind. If it keeps growing, check the indexer invocation logs for `exceededCpu`.
Note that each Stellar ledger holds ~100 events, so catching up a large backlog takes a few
tens of minutes even with the bigger CPU budget — it is network and database work, not just
CPU.

One more fix was needed. A Cron run can take several minutes while the schedule is one
minute, so runs overlap. An older run finishing late could write an **older** cursor over a
newer one, making the lag bounce instead of drain. We made cursor writes monotonic in
`setConsumedLedger()` (`GREATEST`) and added a database trigger
(`infra/db/006_indexer_cursor_monotonic.sql`) so even an old Worker version cannot rewind it.
After that, the cursor moved steadily forward and lag dropped from ~900 to ~570.

## Official reference

Cloudflare Workers limits: <https://developers.cloudflare.com/workers/platform/limits/>
— "CPU time per Cron Trigger: 10 ms (Free), 5 min (Paid, default 30 s)".
