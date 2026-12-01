# Testnet deployment runbook

This takes the project from "code that builds" to "a demo running on Stellar testnet". Test money only. Secrets stay in the Stellar CLI keyring; this document contains public addresses only.

## 0. Done: identities and multisig

All identities were generated with `stellar keys generate <name> --network testnet --fund` and are funded:

| Alias | Address | Role |
| --- | --- | --- |
| `admin-a` | `GD3HZAW56T42TC7XO4NB563Z4JUSJB6HHP6KP4VZE6GXDBJD5UPKPXVU` | admin signer 1 |
| `admin-b` | `GDQAYQJMKERI7PS5IRHE724SESCHTQ6BEFO7N2K6GYJMNYF7Z7KDXUTQ` | admin signer 2 |
| `admin-c` | `GC2YHEP3APEMNARKWJVN5YRFNF3GDHCKD5TNSO2UJFE6PHBI4YRGFNNV` | admin signer 3 |
| `admin-multisig` | `GBSRDFQ7DQBNCAR4HXAM7FBQCSRE33HHKSRVFC5JF256XUACOW3SBBAG` | 2-of-3 admin account |
| `ops` | `GB42CYCD6T3NBODLN2HSXZAYNBFOSGDXAHYANT33UUWVEFTEB5HODTPZ` | ops |
| `keeper` | `GB4ZMP7SLDC2LNM3JLHCEVXN5SUWZTMZJBBYR5LAVYWDVSEUTMHAOUEX` | keeper |
| `originator` | `GAIUDJPZAUIUK6TQ3URMIEOFH7YPK6APMYBK3SVF32C2OOUFNDQOLZQ2` | trucker/SPV |
| `investor-1` | `GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZANE3QTN32ASZW6PF` | investor |
| `investor-2` | `GBZPB2TRQNDAHHKTXD55OHO5RJF5CPIOAEMZ3BOQQR32NZXLIKM3FFES` | investor |
| `deployer` | `GCY6EF7MNV5EBRXB5CNIASO3ZNBZ43AGNXOEHWTMQOIB2XMMSAIO2BN7` | deployment fee payer |
| `issuer-a` | `GAP5RLPQY6SXW2VDB6PHGK63QTMZEPYEGHF4DW2NP5PVN73TBZDESEXV` | mock USDT issuer |
| `issuer-b` | `GCAKL3UXVXJYV7TLIOUFA3QRQYNEA3DBFA6KQSM5EE57DXEBRNV47XON` | second asset issuer |

The 2-of-3 account was configured in transaction `47f487a16da0a0fd8e4cdb6846c82e8e13c4b34d01376ed2aea9fce089f93ea6` (ledger 5941053): three signers at weight 1, master weight 0, all thresholds 2. Verified via Horizon.

Set the network once:

```sh
stellar network use testnet
```

## 1. Issue the two test assets

Deploy the Stellar Asset Contracts:

```sh
stellar contract asset deploy \
  --asset "MOCKUSDT:$(stellar keys address issuer-a)" \
  --source-account issuer-a --network testnet --alias mock-usdt

stellar contract asset deploy \
  --asset "TESTUSD:$(stellar keys address issuer-b)" \
  --source-account issuer-b --network testnet --alias test-usd
```

Record the returned contract IDs as `POOL_ASSET_ADDRESS` and `SECOND_TEST_ASSET_ADDRESS`.

Distribute mock USDT to `originator`, `investor-1`, `investor-2` and `ops`:

1. each holder calls `stellar contract invoke --contract-id mock-usdt --source-account <holder> --network testnet -- trust --addr <holder-address>` — the SAC rejects `mint` before the trustline exists,
2. the issuer mints to each holder with `-- mint --to <holder-address> --amount 10000000000000`.

Verify with `stellar contract invoke --contract-id mock-usdt --source-account <holder> --network testnet -- balance --id <holder-address>`.

## 2. Build and upload the contracts

```sh
cd contracts && stellar contract build
```

Upload each wasm and record its hash:

```sh
for name in shared tranche_vault invoice_registry pool pool_factory; do
  stellar contract upload \
    --wasm "target/wasm32v1-none/release/${name}.wasm" \
    --source-account deployer --network testnet
done
```

Put the hashes into `WASM_HASH_*` in `infra/env/.env.testnet.example`.

## 3. Deploy registry and factory

```sh
stellar contract deploy \
  --wasm target/wasm32v1-none/release/invoice_registry.wasm \
  --source-account deployer --network testnet --alias registry -- \
  --admin "$(stellar keys address admin-multisig)" \
  --ops "$(stellar keys address ops)" \
  --factory "$(stellar keys address deployer)"
```

Deploy the factory with the admin multisig, registry address and wasm hashes as constructor arguments (check `stellar contract info interface --wasm ...` for the exact argument names). Record `REGISTRY_ADDRESS` and `FACTORY_ADDRESS`.

## 4. Add assets and create two pools — two signatures required

The factory admin is the 2-of-3 account whose master weight is 0. Use the multisig account itself as the transaction source and append **two** signatures. Two details matter:

- `stellar tx sign` must also be given `--network testnet`, otherwise it signs with the local passphrase and the network returns `tx_bad_auth`.
- A Soroban call must be simulated after `--build-only` and before signing, or submission returns `tx_malformed`.

```sh
TX=$(stellar contract invoke --contract-id <factory> --source-account <multisig> \
  --network testnet --inclusion-fee 10000 --build-only -- add_asset --asset <asset>)
TX=$(printf '%s' "$TX" | stellar tx simulate --source-account <multisig> --network testnet | tail -1)
TX=$(printf '%s' "$TX" | stellar tx sign --sign-with-key admin-a --network testnet)
TX=$(printf '%s' "$TX" | stellar tx sign --sign-with-key admin-b --network testnet)
printf '%s' "$TX" | stellar tx send --network testnet
```

For `create_pool`, pass `--config-file-path <json>` and a 32-byte hex `--salt`. The JSON fields are listed by `stellar contract invoke ... -- create_pool --help`. Use different salts and assets for the two pools.

**Known gap:** the admin console currently signs with one Varial wallet and cannot yet orchestrate two admin signatures. For the faithful testnet run, execute admin actions with the CLI commands above; investor/originator actions can still use the apps with Varial. Adding two-signature support to the UI is a follow-up.

### Deployment results (2026-11-26)

Steps 1–4 were executed on testnet:

| Item | Value |
| --- | --- |
| Mock USDT contract | `CCKRP4L4UZV6ZHV7K3IJF6M2WQZKMOZS7OMCQFGT42CIETAOTEINL5S4` |
| Second asset contract | `CBM6DQBTYTPNCAHIKI7BRUXNZCTUOM2ED4P5627GU7MYFXH53KHEBQYH` |
| Registry | `CBZPY2NZQQ7S4HDPZ5U44VXZLUCTORCP4HN5O3ZPWPBT3H3JRKVKVUI7` |
| Factory (original deploy record) | `CBFP2Z6IOW6PYFNHBRN2UPSXDSWEHRA246C4BS2ZZE4QCBO5CKOIFMDU` |
| Factory (live `/config`) | `CDBWWFR6YLSZHB7YTI74C4NGS7J57SYDISLQYU5KAINSIQ4TD4CR3UO5` |
| Pool 1 (mock USDT, original — deprecated) | `CDWG7TXTP4BCSOX4SMP6L7JYFHCPZPBJLRTXAZTKUSEK2L5OY42YD5VV` |
| Pool 2 (second asset) | `CCUGFH3SSJRNAEJYHOSPB7N7ZM6SH4XKBPC3MHBJSGUDZZHEUT4AWTV7` |

Key transactions: asset deployment `2ec8155b…` and `88d2fd3a…`; assets added to factory `65db3cd5…` and `ad9ff519…`; pools created `03c32c28…` and `5d298374…`. Mock USDT was minted 1,000,000 units to originator, both investors and ops after each holder called `trust`.

Note: the registry was deployed with the deployer as a placeholder `factory` argument (that field is not read at runtime); the factory itself was deployed with the real registry address.

## 5. Wire the services and apps

1. Copy `infra/env/.env.testnet.example` to a real env file and fill the deployed addresses and hashes.
2. Point the API and indexer at `https://soroban-testnet.stellar.org` and passphrase `Test SDF Network ; September 2015`.
3. Set `NEXT_PUBLIC_API_URL` for each app to the API origin.
4. Set Varial to **Testnet** and import the demo identities you want to use in the UI (test keys only).
5. Apply migrations and start indexer, API and keeper.
6. Seed KYC for the demo wallets through `POST /kyc/webhook` with `{"wallet":"G...","status":"approved"}`.

### Step 5 status — done

`infra/env/testnet.env` holds the public config. The API, indexer and keeper were restarted with it; the four apps still talk to the API on `localhost:3001` and need no rebuild. KYC was seeded for both investors, the originator and ops via the webhook with `x-webhook-secret: demo-secret`.

Two indexer bugs were found and fixed while replaying testnet:

- SDK v17 returns `topic` (singular) with class-style ScVals (`{type:'scvAddress', address:{…}}`), not base64 `topics`; the decoder now handles both shapes and uses `toJSON()` for addresses.
- `getEvents` paginates by **cursor**, not by ledger increments. `rebuild` now follows the cursor; ledger stepping silently skipped events behind busy ledgers.

The index now contains both deployed pools from real testnet events, and the public page renders them. Invoices and epochs are empty until the dry run executes onchain flows.

## 6. Run and record the dry run

Follow `scripts/dry-run.sh`, capture tx hashes and ledger ranges, then:

- compare indexed epochs with `pnpm --filter @audacity/indexer replay:check -- <pool>`,
- fill the independent spreadsheet from `docs/SPREADSHEET-TEMPLATE.md`,
- screenshot the public page.

## Dry run evidence

The recorded run output is in `demo/dry-run.log`. It covers KYC/whitelist, blocked non-whitelisted deposit, epoch-1 deposits, five invoices across three shippers, duplicate/unapproved rejections, repayments at FX 1500 and 1725, two late flags, funding blocked by the late threshold, default write-down, partial recovery, withdrawal and epoch 3.

Bugs found during the run and fixed:

- The pool called the registry's `mark_late`/`mark_default` with an extra argument (`WasmVm UnexpectedSize`). The deployed pool could not be patched, so a corrected wasm was uploaded and a new factory/pool (`CCZG4PSQ…3LQE3VF5CXA`) was deployed for the run. The old pool still exists in event history and has the same UI label (`freight-pool-i`), so `/config` now lists the active pool addresses and the shared selector marks the old one `OLD (do not use)` and shows a short pool-address suffix to tell them apart.
- The protocol fee destination (2-of-3 admin account) needed a mock-USDT trustline before repayments could complete.
- The indexer decoder needed fixes for class-style `u64` topic values and for events whose payload omits invoice number/seller/originator.

## Gate before mainnet

External audit findings closed, upgrade/storage migration tested, production multisig keys generated outside dev laptops, monitoring configured, and the independent spreadsheet reconciled.
