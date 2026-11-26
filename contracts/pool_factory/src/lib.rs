#![no_std]

//! Deploys pools and their two tranche vaults from stored Wasm hashes, and keeps the pool list.

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, panic_with_error, symbol_short, Address,
    BytesN, ContractExecutable, Env, String, Symbol, Vec,
};
use shared::{Error, PoolConfig};

#[contract]
pub struct PoolFactory;

const ADMIN: Symbol = symbol_short!("admin");
const REGISTRY: Symbol = symbol_short!("registry");
const POOL_WASM: Symbol = symbol_short!("pool_wasm");
const VAULT_WASM: Symbol = symbol_short!("vaultwasm");
const POOLS: Symbol = symbol_short!("pools");
const INITIALIZED: Symbol = symbol_short!("init");

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 200_000;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetChanged {
    #[topic]
    pub asset: Address,
    pub supported: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolCreated {
    #[topic]
    pub pool: Address,
    #[topic]
    pub asset: Address,
    pub id: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FactoryDataKey {
    Asset(Address),
}

fn admin(e: &Env) -> Address {
    e.storage().instance().get(&ADMIN).expect("admin not set")
}

#[contractimpl]
impl PoolFactory {
    pub fn __constructor(
        e: Env,
        admin_addr: Address,
        registry: Address,
        pool_wasm: BytesN<32>,
        vault_wasm: BytesN<32>,
    ) {
        if e.storage().instance().has(&INITIALIZED) {
            panic_with_error!(&e, Error::AlreadyInitialized);
        }
        e.storage().instance().set(&ADMIN, &admin_addr);
        e.storage().instance().set(&REGISTRY, &registry);
        e.storage().instance().set(&POOL_WASM, &pool_wasm);
        e.storage().instance().set(&VAULT_WASM, &vault_wasm);
        e.storage().instance().set(&POOLS, &Vec::<Address>::new(&e));
        e.storage().instance().set(&INITIALIZED, &true);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn add_asset(e: Env, asset: Address) {
        admin(&e).require_auth();
        let key = FactoryDataKey::Asset(asset.clone());
        e.storage().persistent().set(&key, &true);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        AssetChanged { asset, supported: true }.publish(&e);
    }

    /// Removal blocks new pools only; existing pools keep running.
    pub fn remove_asset(e: Env, asset: Address) {
        admin(&e).require_auth();
        let key = FactoryDataKey::Asset(asset.clone());
        e.storage().persistent().set(&key, &false);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        AssetChanged { asset, supported: false }.publish(&e);
    }

    pub fn is_supported(e: Env, asset: Address) -> bool {
        e.storage()
            .persistent()
            .get(&FactoryDataKey::Asset(asset))
            .unwrap_or(false)
    }

    /// Admin-only. Deploys the pool and both vaults, then records the pool.
    pub fn create_pool(e: Env, config: PoolConfig, salt: BytesN<32>) -> Address {
        admin(&e).require_auth();
        config.validate().unwrap_or_else(|err| panic_with_error!(&e, err));
        if !Self::is_supported(e.clone(), config.asset.clone()) {
            panic_with_error!(&e, Error::UnsupportedAsset);
        }
        if config.admin != admin(&e) {
            panic_with_error!(&e, Error::Unauthorized);
        }

        let pool_wasm: BytesN<32> = e.storage().instance().get(&POOL_WASM).expect("pool wasm not set");
        let vault_wasm: BytesN<32> = e.storage().instance().get(&VAULT_WASM).expect("vault wasm not set");

        let pool_deployer = e.deployer().with_current_contract(salt.clone());
        let mut bytes = salt.to_array();
        bytes[31] = bytes[31].wrapping_add(1);
        let senior_salt = BytesN::from_array(&e, &bytes);
        bytes[31] = bytes[31].wrapping_add(2);
        let junior_salt = BytesN::from_array(&e, &bytes);

        let registry_address: Address = e
            .storage()
            .instance()
            .get(&REGISTRY)
            .expect("registry not set");
        let pool_address = pool_deployer.deployed_address();
        let senior = e.deployer().with_current_contract(senior_salt).deploy_contract(
            ContractExecutable::Wasm(vault_wasm.clone()),
            (
                pool_address.clone(),
                String::from_str(&e, "Senior Vault"),
                String::from_str(&e, "SR"),
            ),
        );
        let junior = e.deployer().with_current_contract(junior_salt).deploy_contract(
            ContractExecutable::Wasm(vault_wasm),
            (
                pool_address.clone(),
                String::from_str(&e, "Junior Vault"),
                String::from_str(&e, "JR"),
            ),
        );
        let pool = pool_deployer.deploy_contract(
            ContractExecutable::Wasm(pool_wasm),
            (
                config.clone(),
                senior,
                junior,
                registry_address,
            ),
        );

        let mut pools: Vec<Address> = e.storage().instance().get(&POOLS).unwrap_or_else(|| Vec::new(&e));
        pools.push_back(pool.clone());
        e.storage().instance().set(&POOLS, &pools);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        PoolCreated { pool: pool.clone(), asset: config.asset.clone(), id: config.id.clone() }.publish(&e);
        pool
    }

    pub fn pools(e: Env) -> Vec<Address> {
        e.storage().instance().get(&POOLS).unwrap_or_else(|| Vec::new(&e))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    fn setup() -> (Env, Address, Address, Address) {
        let e = Env::default();
        e.mock_all_auths();
        let admin = Address::generate(&e);
        let contract = e.register(
            PoolFactory,
            (
                admin.clone(),
                Address::generate(&e),
                BytesN::from_array(&e, &[1u8; 32]),
                BytesN::from_array(&e, &[2u8; 32]),
            ),
        );
        (e.clone(), admin, contract, Address::generate(&e))
    }

    #[test]
    fn supported_asset_list_is_admin_controlled() {
        let (e, _admin, contract, asset) = setup();
        let client = PoolFactoryClient::new(&e, &contract);
        assert!(!client.is_supported(&asset));
        client.add_asset(&asset);
        assert!(client.is_supported(&asset));
        client.remove_asset(&asset);
        assert!(!client.is_supported(&asset));
        assert_eq!(client.pools().len(), 0);
    }

    #[test]
    fn non_admin_cannot_add_assets() {
        let e = Env::default();
        let admin = Address::generate(&e);
        let contract = e.register(
            PoolFactory,
            (
                admin,
                Address::generate(&e),
                BytesN::from_array(&e, &[1u8; 32]),
                BytesN::from_array(&e, &[2u8; 32]),
            ),
        );
        let client = PoolFactoryClient::new(&e, &contract);
        assert!(client.try_add_asset(&Address::generate(&e)).is_err());
    }
}
