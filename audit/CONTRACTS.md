# Contract surface and authorization

## pool_factory

| Function | Caller / auth | Effect |
| --- | --- | --- |
| `__constructor(admin, registry, pool_wasm, vault_wasm)` | deployer, once | Stores admin, registry and wasm hashes; creates pool list |
| `add_asset(asset)` | admin `require_auth` | Marks asset supported |
| `remove_asset(asset)` | admin `require_auth` | Marks unsupported; existing pools unaffected |
| `is_supported(asset)` | anyone | View |
| `create_pool(config, salt)` | admin `require_auth` | Deploys pool + two vaults from stored hashes; registers pool |
| `pools()` | anyone | View |

Events: `AssetChanged`, `PoolCreated`.

## tranche_vault

| Function | Caller / auth | Effect |
| --- | --- | --- |
| `__constructor(pool, name, ticker)` | deployer, once | Sets owning pool and metadata |
| `name/symbol/decimals/balance/total_supply/allowance` | anyone | Views |
| `approve(from, spender, amount)` | `from.require_auth` | Sets allowance |
| `transfer(from, to, amount)` | `from.require_auth` + destination allowlisted | Moves shares |
| `transfer_from(spender, from, to, amount)` | `spender.require_auth` + allowance + destination allowlisted | Moves shares |
| `mint(to, amount)` | owning pool only | Mints shares; destination must be allowlisted |
| `burn(from, amount)` | owning pool only | Burns shares |
| `set_allowed(who, allowed)` | owning pool only | Updates allowlist |
| `allowlisted(who)` | anyone | View |

Events: `VaultMint`, `VaultBurn`, `VaultTransfer`, `VaultApprove`, `VaultAllowlist`.

## invoice_registry

| Function | Caller / auth | Effect |
| --- | --- | --- |
| `__constructor(admin, ops, factory)` | deployer, once | Stores roles |
| `register(pool, originator, seller, shipper, number, faceLocal, issue, due, hash)` | `originator.require_auth` | Assigns id; global duplicate check on `hash(shipper, number, seller)` |
| `verify(id, fx_rate)` | ops | Sets rate and converted face value; status Verified |
| `reject(id)` | ops | status Rejected |
| `get_invoice(id)` / `get_stats(originator)` | anyone | Views |
| `mark_funded(pool, id, advance)` | `pool.require_auth`, must equal invoice pool | status Funded |
| `post_repayment(pool, id, amount)` | pool only | Records pool-side amount; status Repaid |
| `post_recovery(pool, id, amount)` | pool only | Records recovery; status stays Defaulted |
| `mark_late(pool, id)` / `mark_default(pool, id)` | pool only | Status transitions |

Events: `InvoiceRegistered`, `InvoiceVerified`, `InvoiceStatusChanged`.

## pool

| Function | Caller / auth | Effect |
| --- | --- | --- |
| `__constructor(config, senior_vault, junior_vault, registry)` | deployer, once | Validates config; initialises state |
| `config/paused/snapshot/get_request/get_accounting` | anyone | Views |
| `set_paused(bool)` | admin | Halts deposits and funding |
| `set_params(config)` | admin | Revalidates and replaces parameters; asset/admin immutable |
| `whitelist/unwhitelist(wallets)` | ops | Updates both vault allowlists and local allowlist |
| `request_deposit(wallet, tranche, amount)` | wallet | Transfers USDT wallet → pool; queues request; checks cap/allowlist/pause |
| `request_withdraw(wallet, tranche, shares)` | wallet | Locks shares against pending requests |
| `cancel_request(id)` | requester | Refunds escrowed deposit |
| `close_epoch()` | ops | Accrues income, writes down defaults, accrues senior yield, prices shares, settles deposits then withdrawals |
| `fund_invoice(id)` | originator | Eligibility checks; transfers advance to config payout address |
| `post_repayment(id, amount, ref)` | ops | Transfers amount ops → pool; waterfall; pays fees/holdback |
| `post_recovery(id, amount, ref)` | ops | Same waterfall, invoice stays Defaulted |
| `mark_late/mark_default(id)` | ops | Risk transitions |
| `run_keeper()` | keeper | Applies due-date thresholds |
| `extend_ttls()` | keeper | Extends TTL of open invoice entries |

Events: `DepositRequested`, `WithdrawRequested`, `EpochClosed`, `InvoiceFunded`, `RepaymentPosted`, `RiskEvent`.

## Trust boundaries

- `pool` is the only mint/burn authority for both vaults.
- `invoice_registry` only accepts status updates from the pool recorded on the invoice.
- `pool_factory` is the only admin authority for supported assets and pool deployment.
- No contract holds a user signing key; every privileged action uses `require_auth`.
