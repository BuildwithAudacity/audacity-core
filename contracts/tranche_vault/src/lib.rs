#![no_std]

//! SEP-41-style share token for one tranche. The owning pool is the only mint/burn authority.
//! Transfers are gated by an ops-managed allowlist.

use soroban_sdk::{
    contract, contractevent, contractimpl, panic_with_error, symbol_short, Address, BytesN,
    ContractExecutable, Env, String, Symbol,
};
use shared::Error;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultMint {
    #[topic]
    pub who: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultBurn {
    #[topic]
    pub who: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultTransfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultApprove {
    #[topic]
    pub from: Address,
    #[topic]
    pub spender: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultAllowlist {
    #[topic]
    pub who: Address,
    pub allowed: bool,
}

#[contract]
pub struct TrancheVault;

const POOL: Symbol = symbol_short!("pool");
const NAME: Symbol = symbol_short!("name");
const TICKER: Symbol = symbol_short!("symbol");
const DECIMALS: Symbol = symbol_short!("decimals");
const TOTAL_SUPPLY: Symbol = symbol_short!("supply");
const INITIALIZED: Symbol = symbol_short!("init");
const STORAGE_VERSION: Symbol = symbol_short!("version");

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 200_000;

fn balance_key(e: &Env, who: &Address) -> (Symbol, Address) {
    (Symbol::new(e, "bal"), who.clone())
}

fn allowance_key(e: &Env, from: &Address, spender: &Address) -> (Symbol, Address, Address) {
    (Symbol::new(e, "allow"), from.clone(), spender.clone())
}

fn allowlist_key(e: &Env, who: &Address) -> (Symbol, Address) {
    (Symbol::new(e, "allowed"), who.clone())
}

fn owner_pool(e: &Env) -> Address {
    e.storage().instance().get(&POOL).expect("pool not set")
}

fn read_persistent(e: &Env, key: &(Symbol, Address)) -> i128 {
    e.storage().persistent().get(key).unwrap_or(0)
}

fn write_persistent(e: &Env, key: &(Symbol, Address), value: i128) {
    e.storage().persistent().set(key, &value);
    e.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

#[contractimpl]
impl TrancheVault {
    /// One-time setup. The pool address is the only mint/burn/allowlist authority.
    pub fn __constructor(e: Env, pool: Address, name: String, ticker: String) {
        if e.storage().instance().has(&INITIALIZED) {
            panic_with_error!(&e, Error::AlreadyInitialized);
        }
        e.storage().instance().set(&POOL, &pool);
        e.storage().instance().set(&NAME, &name);
        e.storage().instance().set(&TICKER, &ticker);
        e.storage().instance().set(&DECIMALS, &7u32);
        e.storage().instance().set(&TOTAL_SUPPLY, &0i128);
        e.storage().instance().set(&INITIALIZED, &true);
        e.storage().instance().set(&STORAGE_VERSION, &1u32);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn storage_version(e: Env) -> u32 {
        e.storage().instance().get(&STORAGE_VERSION).unwrap_or(1)
    }

    pub fn upgrade(e: Env, new_wasm: BytesN<32>) {
        owner_pool(&e).require_auth();
        e.deployer()
            .update_current_contract(ContractExecutable::Wasm(new_wasm));
    }

    pub fn migrate(e: Env, to_version: u32) {
        owner_pool(&e).require_auth();
        let current: u32 = e.storage().instance().get(&STORAGE_VERSION).unwrap_or(1);
        if to_version <= current {
            panic_with_error!(&e, Error::InvalidVersion);
        }
        e.storage().instance().set(&STORAGE_VERSION, &to_version);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn name(e: Env) -> String {
        e.storage().instance().get(&NAME).expect("name not set")
    }

    pub fn symbol(e: Env) -> String {
        e.storage().instance().get(&TICKER).expect("symbol not set")
    }

    pub fn decimals(e: Env) -> u32 {
        e.storage().instance().get(&DECIMALS).unwrap_or(7)
    }

    pub fn balance(e: Env, who: Address) -> i128 {
        read_persistent(&e, &balance_key(&e, &who))
    }

    pub fn total_supply(e: Env) -> i128 {
        e.storage().instance().get(&TOTAL_SUPPLY).unwrap_or(0)
    }

    pub fn allowance(e: Env, from: Address, spender: Address) -> i128 {
        e.storage()
            .persistent()
            .get(&allowance_key(&e, &from, &spender))
            .unwrap_or(0)
    }

    pub fn approve(e: Env, from: Address, spender: Address, amount: i128) {
        from.require_auth();
        if amount < 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        let key = allowance_key(&e, &from, &spender);
        e.storage().persistent().set(&key, &amount);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        VaultApprove { from, spender, amount }.publish(&e);
    }

    /// Standard holder transfer. Both the holder auth and the destination allowlist are required.
    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        Self::move_shares(&e, &from, &to, amount);
        VaultTransfer { from, to, amount }.publish(&e);
    }

    pub fn transfer_from(e: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        let key = allowance_key(&e, &from, &spender);
        let allowed: i128 = e.storage().persistent().get(&key).unwrap_or(0);
        if allowed < amount {
            panic_with_error!(&e, Error::InsufficientAllowance);
        }
        e.storage().persistent().set(&key, &(allowed - amount));
        Self::move_shares(&e, &from, &to, amount);
        VaultTransfer { from, to, amount }.publish(&e);
    }

    fn move_shares(e: &Env, from: &Address, to: &Address, amount: i128) {
        if amount <= 0 {
            panic_with_error!(e, Error::InvalidAmount);
        }
        let is_allowed: bool = e
            .storage()
            .persistent()
            .get(&allowlist_key(e, to))
            .unwrap_or(false);
        if !is_allowed {
            panic_with_error!(e, Error::NotWhitelisted);
        }
        let from_key = balance_key(e, from);
        let to_key = balance_key(e, to);
        let from_balance = read_persistent(e, &from_key);
        if from_balance < amount {
            panic_with_error!(e, Error::InsufficientBalance);
        }
        let to_balance = read_persistent(e, &to_key);
        write_persistent(e, &from_key, from_balance - amount);
        write_persistent(
            e,
            &to_key,
            to_balance.checked_add(amount).unwrap_or_else(|| panic_with_error!(e, Error::MathOverflow)),
        );
    }

    /// Pool-only: mint shares at epoch settlement.
    pub fn mint(e: Env, to: Address, amount: i128) {
        owner_pool(&e).require_auth();
        if amount <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        let is_allowed: bool = e
            .storage()
            .persistent()
            .get(&allowlist_key(&e, &to))
            .unwrap_or(false);
        if !is_allowed {
            panic_with_error!(&e, Error::NotWhitelisted);
        }
        let key = balance_key(&e, &to);
        let balance = read_persistent(&e, &key);
        write_persistent(
            &e,
            &key,
            balance.checked_add(amount).unwrap_or_else(|| panic_with_error!(&e, Error::MathOverflow)),
        );
        let supply: i128 = e.storage().instance().get(&TOTAL_SUPPLY).unwrap_or(0);
        e.storage()
            .instance()
            .set(&TOTAL_SUPPLY, &supply.checked_add(amount).unwrap_or_else(|| panic_with_error!(&e, Error::MathOverflow)));
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        VaultMint { who: to, amount }.publish(&e);
    }

    /// Pool-only: burn shares at epoch settlement.
    pub fn burn(e: Env, from: Address, amount: i128) {
        owner_pool(&e).require_auth();
        let key = balance_key(&e, &from);
        let balance = read_persistent(&e, &key);
        if amount <= 0 || balance < amount {
            panic_with_error!(&e, Error::InsufficientBalance);
        }
        write_persistent(&e, &key, balance - amount);
        let supply: i128 = e.storage().instance().get(&TOTAL_SUPPLY).unwrap_or(0);
        e.storage()
            .instance()
            .set(&TOTAL_SUPPLY, &(supply - amount));
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        VaultBurn { who: from, amount }.publish(&e);
    }

    /// Pool-only: ops decisions arrive through the pool as allowlist updates.
    pub fn set_allowed(e: Env, who: Address, allowed: bool) {
        owner_pool(&e).require_auth();
        let key = allowlist_key(&e, &who);
        e.storage().persistent().set(&key, &allowed);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        VaultAllowlist { who, allowed }.publish(&e);
    }

    pub fn allowlisted(e: Env, who: Address) -> bool {
        e.storage()
            .persistent()
            .get(&allowlist_key(&e, &who))
            .unwrap_or(false)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn mint_burn_and_transfer_respect_allowlist() {
        let e = Env::default();
        e.mock_all_auths();
        let pool = Address::generate(&e);
        let a = Address::generate(&e);
        let b = Address::generate(&e);
        let contract = e.register(TrancheVault, (&pool, String::from_str(&e, "Senior"), String::from_str(&e, "SR")));
        let client = TrancheVaultClient::new(&e, &contract);

        client.set_allowed(&a, &true);
        client.mint(&a, &1_000);
        assert_eq!(client.balance(&a), 1_000);
        assert_eq!(client.total_supply(), 1_000);

        client.set_allowed(&b, &true);
        client.transfer(&a, &b, &400);
        assert_eq!(client.balance(&a), 600);
        assert_eq!(client.balance(&b), 400);

        client.burn(&b, &400);
        assert_eq!(client.total_supply(), 600);
        assert!(client.allowlisted(&b));
    }

    #[test]
    fn non_allowlisted_recipient_is_rejected() {
        let e = Env::default();
        e.mock_all_auths();
        let pool = Address::generate(&e);
        let a = Address::generate(&e);
        let b = Address::generate(&e);
        let contract = e.register(TrancheVault, (&pool, String::from_str(&e, "Junior"), String::from_str(&e, "JR")));
        let client = TrancheVaultClient::new(&e, &contract);
        client.set_allowed(&a, &true);
        client.mint(&a, &100);
        assert!(client.try_transfer(&a, &b, &1).is_err());
    }
}
