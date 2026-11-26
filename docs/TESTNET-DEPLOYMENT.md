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

1. each holder needs a trustline for `MOCKUSDT:issuer-a` (`stellar tx new change-trust --help`),
2. the issuer sends them tokens (`stellar tx new payment --help`).

Use `--network testnet` and fund fees with friendbot if needed. Verify with the asset contract's `balance` function.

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

The factory admin is the 2-of-3 account, whose master weight is 0. A transaction must be sourced from a fee-paying G account and authorized by **two** of the three signers. With the CLI, that means passing two `--sign-with-key` flags:

```sh
stellar contract invoke \
  --id <factory-address> --network testnet \
  --source-account deployer \
  --sign-with-key admin-a --sign-with-key admin-b \
  -- add_asset --asset <mock-usdt-address>
```

Repeat with `admin-a` + `admin-c` for the second asset, then call `create_pool` twice with the two `PoolConfig` values (per-pool parameters come from the PRD and `infra/env/.env.testnet.example`). Record both pool addresses.

**Known gap:** the admin console currently signs with one Varial wallet and cannot yet orchestrate two admin signatures. For the faithful testnet run, execute admin actions with the CLI commands above; investor/originator actions can still use the apps with Varial. Adding two-signature support to the UI is a follow-up.

## 5. Wire the services and apps

1. Copy `infra/env/.env.testnet.example` to a real env file and fill the deployed addresses and hashes.
2. Point the API and indexer at `https://soroban-testnet.stellar.org` and passphrase `Test SDF Network ; September 2015`.
3. Set `NEXT_PUBLIC_API_URL` for each app to the API origin.
4. Set Varial to **Testnet** and import the demo identities you want to use in the UI (test keys only).
5. Apply migrations and start indexer, API and keeper.
6. Seed KYC for the demo wallets through `POST /kyc/webhook` with `{"wallet":"G...","status":"approved"}`.

## 6. Run and record the dry run

Follow `scripts/dry-run.sh`, capture tx hashes and ledger ranges, then:

- compare indexed epochs with `pnpm --filter @audacity/indexer replay:check -- <pool>`,
- fill the independent spreadsheet from `docs/SPREADSHEET-TEMPLATE.md`,
- screenshot the public page.

## Gate before mainnet

External audit findings closed, upgrade/storage migration tested, production multisig keys generated outside dev laptops, monitoring configured, and the independent spreadsheet reconciled.
