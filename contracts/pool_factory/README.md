# pool_factory

One instance. Keeps the supported-asset list and stored wasm hashes; `create_pool(config)` deploys one `pool` and two `tranche_vault` contracts, wires roles, registers the pool and emits `pool_created`. Admin multisig only. Planned in P1.4.
