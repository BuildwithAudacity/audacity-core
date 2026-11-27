#![no_std]
#![allow(clippy::too_many_arguments)]

//! The pool contract: holds pool-side cash, runs epochs, funds invoices and values both tranches.
//! Token movement is represented as pool-side bookkeeping here; the SEP-41 transfer integration
//! is wired at deployment time in P4.

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, panic_with_error, symbol_short, Address,
    token::Client as TokenClient, BytesN, ContractExecutable, Env, IntoVal, String, Symbol,
    TryFromVal, Val, Vec,
};
use shared::{
    annual_down, bps_down, min_signed, mul_div_down, Error, InvoiceRecord,
    InvoiceStatus, PoolConfig, Tranche,
};

#[contract]
pub struct Pool;

const CONFIG: Symbol = symbol_short!("config");
const REGISTRY: Symbol = symbol_short!("registry");
const SENIOR_VAULT: Symbol = symbol_short!("svault");
const JUNIOR_VAULT: Symbol = symbol_short!("jvault");
const CASH: Symbol = symbol_short!("cash");
const ESCROW: Symbol = symbol_short!("escrow");
const EPOCH: Symbol = symbol_short!("epoch");
const PAUSED: Symbol = symbol_short!("paused");
const SENIOR_VALUE: Symbol = symbol_short!("svalue");
const SENIOR_SUPPLY: Symbol = symbol_short!("ssupply");
const JUNIOR_SUPPLY: Symbol = symbol_short!("jsupply");
const ACCOUNTING_IDS: Symbol = symbol_short!("acc_ids");
const NEXT_REQUEST_ID: Symbol = symbol_short!("req_id");
const REQUEST_IDS: Symbol = symbol_short!("req_ids");
const INITIALIZED: Symbol = symbol_short!("init");
const STORAGE_VERSION: Symbol = symbol_short!("version");
const MIGRATED_TO: Symbol = symbol_short!("migrated");

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 200_000;
const SCALE: i128 = 10_000_000;
const SECONDS_PER_DAY: u64 = 86_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PoolDataKey {
    Allowlist(Address),
    Shares(Tranche, Address),
    Accounting(u64),
    Request(u64),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RequestKind {
    Deposit,
    Withdraw,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RequestStatus {
    Pending,
    Settled,
    Cancelled,
    Partial,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Request {
    pub id: u64,
    pub day: u64,
    pub wallet: Address,
    pub tranche: Tranche,
    pub kind: RequestKind,
    pub amount: i128,
    pub filled: i128,
    pub status: RequestStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceAccounting {
    pub id: u64,
    pub status: InvoiceStatus,
    pub face_value: i128,
    pub advance: i128,
    pub discount_total: i128,
    pub accrued: i128,
    pub repaid_principal: i128,
    pub repaid_income: i128,
    pub servicing_fee: i128,
    pub protocol_fee: i128,
    pub holdback: i128,
    pub write_down: i128,
    pub fund_date: u64,
    pub tenor_days: u32,
    pub shipper: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Snapshot {
    pub epoch: u32,
    pub cash: i128,
    pub escrow: i128,
    pub pool_value: i128,
    pub senior_value: i128,
    pub junior_value: i128,
    pub senior_price: i128,
    pub junior_price: i128,
    pub senior_supply: i128,
    pub junior_supply: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DepositRequested {
    #[topic]
    pub wallet: Address,
    pub tranche: Tranche,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WithdrawRequested {
    #[topic]
    pub wallet: Address,
    pub tranche: Tranche,
    pub shares: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EpochClosed {
    pub epoch: u32,
    pub pool_value: i128,
    pub senior_price: i128,
    pub junior_price: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceFunded {
    #[topic]
    pub id: u64,
    pub advance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RepaymentPosted {
    #[topic]
    pub id: u64,
    pub principal: i128,
    pub income: i128,
    pub fees: i128,
    pub holdback: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RiskEvent {
    #[topic]
    pub id: u64,
    pub kind: Symbol,
    pub amount: i128,
}

fn config(e: &Env) -> PoolConfig {
    e.storage().instance().get(&CONFIG).expect("config not set")
}

fn registry(e: &Env) -> Address {
    e.storage().instance().get(&REGISTRY).expect("registry not set")
}

fn token(e: &Env) -> TokenClient<'_> {
    TokenClient::new(e, &config(e).asset)
}

/// Move real SEP-41 units; zero-amount moves are skipped.
fn transfer(e: &Env, from: &Address, to: &Address, amount: i128) {
    if amount > 0 {
        token(e).transfer(from, to, &amount);
    }
}

fn vault(e: &Env, tranche: &Tranche) -> Address {
    let key = match tranche {
        Tranche::Senior => SENIOR_VAULT,
        Tranche::Junior => JUNIOR_VAULT,
    };
    e.storage().instance().get(&key).expect("vault not set")
}

fn call<T>(e: &Env, contract: &Address, func: &str, args: Vec<Val>) -> T
where
    T: TryFromVal<Env, Val>,
{
    e.invoke_contract(contract, &Symbol::new(e, func), args)
}

fn vault_mint(e: &Env, tranche: &Tranche, to: &Address, amount: i128) {
    let _: () = call(e, &vault(e, tranche), "mint", (to.clone(), amount).into_val(e));
}

fn vault_burn(e: &Env, tranche: &Tranche, from: &Address, amount: i128) {
    let _: () = call(e, &vault(e, tranche), "burn", (from.clone(), amount).into_val(e));
}

fn vault_set_allowed(e: &Env, tranche: &Tranche, who: &Address, allowed: bool) {
    let _: () = call(
        e,
        &vault(e, tranche),
        "set_allowed",
        (who.clone(), allowed).into_val(e),
    );
}

fn registry_invoice(e: &Env, id: u64) -> InvoiceRecord {
    call(e, &registry(e), "get_invoice", (id,).into_val(e))
}

fn registry_status_call(e: &Env, func: &str, id: u64) {
    let pool = e.current_contract_address();
    let _: () = call(e, &registry(e), func, (pool, id).into_val(e));
}

fn registry_call(e: &Env, func: &str, id: u64, amount: i128) {
    let pool = e.current_contract_address();
    let _: () = call(
        e,
        &registry(e),
        func,
        (pool, id, amount).into_val(e),
    );
}

fn get_accounting(e: &Env, id: u64) -> InvoiceAccounting {
    e.storage()
        .persistent()
        .get(&PoolDataKey::Accounting(id))
        .unwrap_or_else(|| panic_with_error!(e, Error::UnknownInvoice))
}

fn put_accounting(e: &Env, record: &InvoiceAccounting) {
    let key = PoolDataKey::Accounting(record.id);
    e.storage().persistent().set(&key, record);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

fn get_request(e: &Env, id: u64) -> Request {
    e.storage()
        .persistent()
        .get(&PoolDataKey::Request(id))
        .unwrap_or_else(|| panic_with_error!(e, Error::InvalidStatus))
}

fn put_request(e: &Env, request: &Request) {
    let key = PoolDataKey::Request(request.id);
    e.storage().persistent().set(&key, request);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

fn shares(e: &Env, tranche: &Tranche, who: &Address) -> i128 {
    e.storage()
        .persistent()
        .get(&PoolDataKey::Shares(tranche.clone(), who.clone()))
        .unwrap_or(0)
}

fn set_shares(e: &Env, tranche: &Tranche, who: &Address, value: i128) {
    let key = PoolDataKey::Shares(tranche.clone(), who.clone());
    e.storage().persistent().set(&key, &value);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

fn cash(e: &Env) -> i128 {
    e.storage().instance().get(&CASH).unwrap_or(0)
}

fn set_cash(e: &Env, value: i128) {
    e.storage().instance().set(&CASH, &value);
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn senior_value(e: &Env) -> i128 {
    e.storage().instance().get(&SENIOR_VALUE).unwrap_or(0)
}

fn set_senior_value(e: &Env, value: i128) {
    e.storage().instance().set(&SENIOR_VALUE, &value);
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn supply(e: &Env, tranche: &Tranche) -> i128 {
    let key = match tranche {
        Tranche::Senior => SENIOR_SUPPLY,
        Tranche::Junior => JUNIOR_SUPPLY,
    };
    e.storage().instance().get(&key).unwrap_or(0)
}

fn set_supply(e: &Env, tranche: &Tranche, value: i128) {
    let key = match tranche {
        Tranche::Senior => SENIOR_SUPPLY,
        Tranche::Junior => JUNIOR_SUPPLY,
    };
    e.storage().instance().set(&key, &value);
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn price(value: i128, total_supply: i128) -> i128 {
    if total_supply == 0 {
        SCALE
    } else {
        value.saturating_mul(SCALE) / total_supply
    }
}

fn accounting_ids(e: &Env) -> Vec<u64> {
    e.storage().instance().get(&ACCOUNTING_IDS).unwrap_or_else(|| Vec::new(e))
}

fn request_ids(e: &Env) -> Vec<u64> {
    e.storage().instance().get(&REQUEST_IDS).unwrap_or_else(|| Vec::new(e))
}

fn accrue(e: &Env) {
    let now = e.ledger().timestamp();
    for id in accounting_ids(e).iter() {
        let mut acc = get_accounting(e, id);
        if acc.status != InvoiceStatus::Funded && acc.status != InvoiceStatus::Late {
            continue;
        }
        let tenor = i128::from(acc.tenor_days);
        if tenor == 0 {
            continue;
        }
        let elapsed = i128::from((now.saturating_sub(acc.fund_date)) / SECONDS_PER_DAY);
        acc.accrued = (acc.discount_total * min_signed(elapsed, tenor)) / tenor;
        put_accounting(e, &acc);
    }
}

fn derive(e: &Env) -> Snapshot {
    let mut advances = 0i128;
    let mut income = 0i128;
    let mut pool_value = cash(e);
    let escrow: i128 = e.storage().instance().get(&ESCROW).unwrap_or(0);
    let sv = senior_value(e);
    for id in accounting_ids(e).iter() {
        let acc = get_accounting(e, id);
        if acc.status == InvoiceStatus::Funded || acc.status == InvoiceStatus::Late {
            advances += acc.advance - acc.repaid_principal;
            income += acc.accrued - acc.repaid_income;
        }
    }
    pool_value += advances + income;
    let junior = pool_value - sv;
    let ss = supply(e, &Tranche::Senior);
    let js = supply(e, &Tranche::Junior);
    Snapshot {
        epoch: e.storage().instance().get(&EPOCH).unwrap_or(0),
        cash: cash(e),
        escrow,
        pool_value,
        senior_value: sv,
        junior_value: junior,
        senior_price: price(sv, ss),
        junior_price: price(junior, js),
        senior_supply: ss,
        junior_supply: js,
    }
}

fn cap_senior(e: &Env, snap: &Snapshot) {
    if snap.senior_value > snap.pool_value {
        set_senior_value(e, snap.pool_value);
    }
}

#[contractimpl]
impl Pool {
    pub fn __constructor(
        e: Env,
        cfg: PoolConfig,
        senior_vault: Address,
        junior_vault: Address,
        invoice_registry: Address,
    ) {
        if e.storage().instance().has(&INITIALIZED) {
            panic_with_error!(&e, Error::AlreadyInitialized);
        }
        cfg.validate().unwrap_or_else(|err| panic_with_error!(&e, err));
        e.storage().instance().set(&CONFIG, &cfg);
        e.storage().instance().set(&SENIOR_VAULT, &senior_vault);
        e.storage().instance().set(&JUNIOR_VAULT, &junior_vault);
        e.storage().instance().set(&REGISTRY, &invoice_registry);
        e.storage().instance().set(&CASH, &0i128);
        e.storage().instance().set(&ESCROW, &0i128);
        e.storage().instance().set(&EPOCH, &0u32);
        e.storage().instance().set(&PAUSED, &false);
        e.storage().instance().set(&SENIOR_VALUE, &0i128);
        e.storage().instance().set(&SENIOR_SUPPLY, &0i128);
        e.storage().instance().set(&JUNIOR_SUPPLY, &0i128);
        e.storage().instance().set(&ACCOUNTING_IDS, &Vec::<u64>::new(&e));
        e.storage().instance().set(&REQUEST_IDS, &Vec::<u64>::new(&e));
        e.storage().instance().set(&NEXT_REQUEST_ID, &0u64);
        e.storage().instance().set(&INITIALIZED, &true);
        e.storage().instance().set(&STORAGE_VERSION, &1u32);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn config(e: Env) -> PoolConfig {
        config(&e)
    }

    pub fn paused(e: Env) -> bool {
        e.storage().instance().get(&PAUSED).unwrap_or(false)
    }

    pub fn set_paused(e: Env, paused: bool) {
        let cfg = config(&e);
        cfg.admin.require_auth();
        e.storage().instance().set(&PAUSED, &paused);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn set_params(e: Env, new_config: PoolConfig) {
        let cfg = config(&e);
        cfg.admin.require_auth();
        new_config.validate().unwrap_or_else(|err| panic_with_error!(&e, err));
        if new_config.asset != cfg.asset || new_config.admin != cfg.admin {
            panic_with_error!(&e, Error::InvalidConfig);
        }
        e.storage().instance().set(&CONFIG, &new_config);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    /// Storage schema version, checked by `migrate` before any migration runs.
    pub fn storage_version(e: Env) -> u32 {
        e.storage().instance().get(&STORAGE_VERSION).unwrap_or(1)
    }

    /// Admin multisig replaces this contract's Wasm. Migration is a separate step.
    pub fn upgrade(e: Env, new_wasm: BytesN<32>) {
        config(&e).admin.require_auth();
        e.deployer()
            .update_current_contract(ContractExecutable::Wasm(new_wasm));
    }

    /// Run after `upgrade`. Rejects stale versions and records the applied version.
    pub fn migrate(e: Env, to_version: u32) {
        config(&e).admin.require_auth();
        let current: u32 = e.storage().instance().get(&STORAGE_VERSION).unwrap_or(1);
        if to_version <= current {
            panic_with_error!(&e, Error::InvalidVersion);
        }
        e.storage().instance().set(&MIGRATED_TO, &to_version);
        e.storage().instance().set(&STORAGE_VERSION, &to_version);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    /// Ops allowlists KYC-passed wallets on both tranche vaults.
    pub fn whitelist(e: Env, wallets: Vec<Address>) {
        let cfg = config(&e);
        cfg.ops.require_auth();
        for wallet in wallets.iter() {
            e.storage()
                .persistent()
                .set(&PoolDataKey::Allowlist(wallet.clone()), &true);
            vault_set_allowed(&e, &Tranche::Senior, &wallet, true);
            vault_set_allowed(&e, &Tranche::Junior, &wallet, true);
        }
    }

    pub fn unwhitelist(e: Env, wallets: Vec<Address>) {
        let cfg = config(&e);
        cfg.ops.require_auth();
        for wallet in wallets.iter() {
            e.storage()
                .persistent()
                .set(&PoolDataKey::Allowlist(wallet.clone()), &false);
            vault_set_allowed(&e, &Tranche::Senior, &wallet, false);
            vault_set_allowed(&e, &Tranche::Junior, &wallet, false);
        }
    }

    fn assert_whitelisted(e: &Env, wallet: &Address) {
        let ok: bool = e
            .storage()
            .persistent()
            .get(&PoolDataKey::Allowlist(wallet.clone()))
            .unwrap_or(false);
        if !ok {
            panic_with_error!(e, Error::NotWhitelisted);
        }
    }

    pub fn request_deposit(e: Env, wallet: Address, tranche: Tranche, amount: i128) -> u64 {
        wallet.require_auth();
        let cfg = config(&e);
        if Self::paused(e.clone()) {
            panic_with_error!(&e, Error::Paused);
        }
        if amount <= 0 || amount > cfg.deposit_cap_per_wallet {
            panic_with_error!(&e, Error::LimitExceeded);
        }
        Self::assert_whitelisted(&e, &wallet);
        transfer(&e, &wallet, &e.current_contract_address(), amount);
        let id: u64 = e.storage().instance().get(&NEXT_REQUEST_ID).unwrap_or(0);
        let request = Request {
            id,
            day: e.ledger().timestamp(),
            wallet: wallet.clone(),
            tranche: tranche.clone(),
            kind: RequestKind::Deposit,
            amount,
            filled: 0,
            status: RequestStatus::Pending,
        };
        put_request(&e, &request);
        let mut ids = request_ids(&e);
        ids.push_back(id);
        e.storage().instance().set(&REQUEST_IDS, &ids);
        e.storage().instance().set(&NEXT_REQUEST_ID, &(id + 1));
        let escrow: i128 = e.storage().instance().get(&ESCROW).unwrap_or(0);
        e.storage()
            .instance()
            .set(&ESCROW, &(escrow + amount));
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        DepositRequested { wallet, tranche, amount }.publish(&e);
        id
    }

    pub fn request_withdraw(e: Env, wallet: Address, tranche: Tranche, amount: i128) -> u64 {
        wallet.require_auth();
        if amount <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        let mut locked = 0i128;
        for id in request_ids(&e).iter() {
            let r = get_request(&e, id);
            if r.status == RequestStatus::Pending && r.kind == RequestKind::Withdraw
                && r.wallet == wallet && r.tranche == tranche
            {
                locked += r.amount - r.filled;
            }
        }
        if shares(&e, &tranche, &wallet) - locked < amount {
            panic_with_error!(&e, Error::InsufficientBalance);
        }
        let id: u64 = e.storage().instance().get(&NEXT_REQUEST_ID).unwrap_or(0);
        let request = Request {
            id,
            day: e.ledger().timestamp(),
            wallet: wallet.clone(),
            tranche: tranche.clone(),
            kind: RequestKind::Withdraw,
            amount,
            filled: 0,
            status: RequestStatus::Pending,
        };
        put_request(&e, &request);
        let mut ids = request_ids(&e);
        ids.push_back(id);
        e.storage().instance().set(&REQUEST_IDS, &ids);
        e.storage().instance().set(&NEXT_REQUEST_ID, &(id + 1));
        WithdrawRequested { wallet, tranche, shares: amount }.publish(&e);
        id
    }

    pub fn cancel_request(e: Env, id: u64) {
        let mut request = get_request(&e, id);
        request.wallet.require_auth();
        if request.status != RequestStatus::Pending {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        if request.kind == RequestKind::Deposit {
            let escrow: i128 = e.storage().instance().get(&ESCROW).unwrap_or(0);
            e.storage().instance().set(&ESCROW, &(escrow - request.amount));
            transfer(&e, &e.current_contract_address(), &request.wallet, request.amount);
        }
        request.status = RequestStatus::Cancelled;
        put_request(&e, &request);
    }

    /// Epoch close: accrue, write down, accrue senior yield, price, settle deposits then withdrawals.
    pub fn close_epoch(e: Env) -> Snapshot {
        let cfg = config(&e);
        cfg.ops.require_auth();
        accrue(&e);
        let mut snap = derive(&e);

        let yield_amount = annual_down(
            snap.senior_value,
            cfg.senior_target_rate_bps,
            cfg.cycle_days,
        )
        .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
        set_senior_value(&e, min_signed(snap.senior_value + yield_amount, snap.pool_value));
        snap = derive(&e);
        cap_senior(&e, &snap);

        for id in request_ids(&e).iter() {
            let mut request = get_request(&e, id);
            if request.status != RequestStatus::Pending || request.kind != RequestKind::Deposit {
                continue;
            }
            let p = match request.tranche {
                Tranche::Senior => snap.senior_price,
                Tranche::Junior => snap.junior_price,
            };
            let new_shares = mul_div_down(request.amount, SCALE, p)
                .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
            if new_shares <= 0 {
                continue;
            }
            vault_mint(&e, &request.tranche, &request.wallet, new_shares);
            set_shares(
                &e,
                &request.tranche,
                &request.wallet,
                shares(&e, &request.tranche, &request.wallet) + new_shares,
            );
            set_supply(&e, &request.tranche, supply(&e, &request.tranche) + new_shares);
            if request.tranche == Tranche::Senior {
                set_senior_value(&e, senior_value(&e) + request.amount);
            }
            let escrow: i128 = e.storage().instance().get(&ESCROW).unwrap_or(0);
            e.storage().instance().set(&ESCROW, &(escrow - request.amount));
            set_cash(&e, cash(&e) + request.amount);
            request.filled = new_shares;
            request.status = RequestStatus::Settled;
            put_request(&e, &request);
        }

        snap = derive(&e);
        for id in request_ids(&e).iter() {
            let mut request = get_request(&e, id);
            if request.status != RequestStatus::Pending && request.status != RequestStatus::Partial {
                continue;
            }
            if request.kind != RequestKind::Withdraw {
                continue;
            }
            let p = match request.tranche {
                Tranche::Senior => snap.senior_price,
                Tranche::Junior => snap.junior_price,
            };
            if p <= 0 {
                continue;
            }
            let mut remaining = request.amount - request.filled;
            let mut payout = mul_div_down(remaining, p, SCALE)
                .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
            if payout > cash(&e) {
                payout = cash(&e);
                remaining = mul_div_down(payout, SCALE, p)
                    .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
            }
            if request.tranche == Tranche::Junior {
                let after_pool = snap.pool_value - payout;
                let after_junior = after_pool - snap.senior_value;
                let min_junior = bps_down(after_pool, cfg.min_junior_ratio_bps)
                    .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
                if after_junior < min_junior {
                    continue;
                }
            }
            if payout <= 0 || remaining <= 0 {
                continue;
            }
            vault_burn(&e, &request.tranche, &request.wallet, remaining);
            set_shares(
                &e,
                &request.tranche,
                &request.wallet,
                shares(&e, &request.tranche, &request.wallet) - remaining,
            );
            set_supply(&e, &request.tranche, supply(&e, &request.tranche) - remaining);
            if request.tranche == Tranche::Senior {
                set_senior_value(&e, senior_value(&e) - payout);
            }
            set_cash(&e, cash(&e) - payout);
            transfer(&e, &e.current_contract_address(), &request.wallet, payout);
            request.filled += remaining;
            request.status = if request.filled == request.amount {
                RequestStatus::Settled
            } else {
                RequestStatus::Partial
            };
            put_request(&e, &request);
            snap = derive(&e);
        }

        let epoch: u32 = e.storage().instance().get(&EPOCH).unwrap_or(0) + 1;
        e.storage().instance().set(&EPOCH, &epoch);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        snap = derive(&e);
        EpochClosed {
            epoch,
            pool_value: snap.pool_value,
            senior_price: snap.senior_price,
            junior_price: snap.junior_price,
        }
        .publish(&e);
        snap
    }

    pub fn fund_invoice(e: Env, id: u64) -> i128 {
        let cfg = config(&e);
        cfg.originator.require_auth();
        if Self::paused(e.clone()) {
            panic_with_error!(&e, Error::Paused);
        }
        let record = registry_invoice(&e, id);
        if record.status != InvoiceStatus::Verified {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        if !cfg.approved_shippers.contains(record.shipper_id.clone()) {
            panic_with_error!(&e, Error::InvalidConfig);
        }
        let tenor_days = ((record.due_date - record.issue_date) / SECONDS_PER_DAY) as u32;
        if tenor_days < cfg.min_tenor_days || tenor_days > cfg.max_tenor_days {
            panic_with_error!(&e, Error::InvalidConfig);
        }
        let snap = derive(&e);
        let mut late_count = 0u32;
        for acc_id in accounting_ids(&e).iter() {
            let acc = get_accounting(&e, acc_id);
            if acc.status == InvoiceStatus::Late {
                late_count += 1;
            }
        }
        if late_count >= cfg.late_threshold_count {
            panic_with_error!(&e, Error::Paused);
        }
        let advance = bps_down(record.face_value, cfg.advance_rate_bps)
            .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
        if advance > cash(&e) {
            panic_with_error!(&e, Error::InsufficientCash);
        }
        let mut shipper_outstanding = 0i128;
        for acc_id in accounting_ids(&e).iter() {
            let acc = get_accounting(&e, acc_id);
            if acc.shipper == record.shipper_id
                && (acc.status == InvoiceStatus::Funded || acc.status == InvoiceStatus::Late)
            {
                shipper_outstanding += acc.advance - acc.repaid_principal;
            }
        }
        let cap = bps_down(snap.pool_value, cfg.concentration_cap_bps)
            .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
        if shipper_outstanding + advance > cap {
            panic_with_error!(&e, Error::LimitExceeded);
        }
        if snap.junior_value < bps_down(snap.pool_value, cfg.min_junior_ratio_bps)
            .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow))
        {
            panic_with_error!(&e, Error::LimitExceeded);
        }

        let discount_total = annual_down(advance, cfg.discount_rate_bps, tenor_days)
            .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
        let accounting = InvoiceAccounting {
            id,
            status: InvoiceStatus::Funded,
            face_value: record.face_value,
            advance,
            discount_total,
            accrued: 0,
            repaid_principal: 0,
            repaid_income: 0,
            servicing_fee: 0,
            protocol_fee: 0,
            holdback: 0,
            write_down: 0,
            fund_date: e.ledger().timestamp(),
            tenor_days,
            shipper: record.shipper_id,
        };
        put_accounting(&e, &accounting);
        let mut ids = accounting_ids(&e);
        ids.push_back(id);
        e.storage().instance().set(&ACCOUNTING_IDS, &ids);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        registry_call(&e, "mark_funded", id, advance);
        set_cash(&e, cash(&e) - advance);
        transfer(&e, &e.current_contract_address(), &cfg.payout_address, advance);
        InvoiceFunded { id, advance }.publish(&e);
        advance
    }

    fn waterfall(e: &Env, id: u64, amount: i128, recovery: bool) {
        let cfg = config(e);
        // Ops posts the collected USDT into the pool; fees and holdback leave it here.
        transfer(e, &cfg.ops, &e.current_contract_address(), amount);
        accrue(e);
        let mut acc = get_accounting(e, id);
        let mut remaining = amount;
        let principal = min_signed(remaining, acc.advance - acc.repaid_principal);
        acc.repaid_principal += principal;
        remaining -= principal;

        let income = min_signed(remaining, acc.accrued - acc.repaid_income);
        acc.repaid_income += income;
        remaining -= income;

        let servicing = min_signed(remaining, bps_down(acc.face_value, cfg.servicing_fee_bps)
            .unwrap_or_else(|_| panic_with_error!(e, Error::MathOverflow)));
        remaining -= servicing;
        let protocol = min_signed(remaining, bps_down(acc.face_value, cfg.protocol_fee_bps)
            .unwrap_or_else(|_| panic_with_error!(e, Error::MathOverflow)));
        remaining -= protocol;
        let holdback = remaining;

        acc.servicing_fee += servicing;
        acc.protocol_fee += protocol;
        acc.holdback += holdback;
        let pool_address = e.current_contract_address();
        transfer(e, &pool_address, &cfg.servicer_address, servicing);
        transfer(e, &pool_address, &cfg.protocol_address, protocol);
        transfer(e, &pool_address, &cfg.payout_address, holdback);
        set_cash(e, cash(e) + principal + income);
        let fees = servicing + protocol;
        if !recovery && acc.repaid_principal == acc.advance && acc.repaid_income == acc.discount_total {
            acc.status = InvoiceStatus::Repaid;
        }
        put_accounting(e, &acc);
        registry_call(e, if recovery { "post_recovery" } else { "post_repayment" }, id, principal + income);
        RepaymentPosted { id, principal, income, fees, holdback }.publish(e);
    }

    pub fn post_repayment(e: Env, id: u64, amount: i128, _ref: String) {
        config(&e).ops.require_auth();
        if amount <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        Self::waterfall(&e, id, amount, false);
    }

    pub fn post_recovery(e: Env, id: u64, amount: i128, _ref: String) {
        config(&e).ops.require_auth();
        if amount <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        let acc = get_accounting(&e, id);
        if acc.status != InvoiceStatus::Defaulted {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        Self::waterfall(&e, id, amount, true);
    }

    pub fn mark_late(e: Env, id: u64) {
        config(&e).ops.require_auth();
        let mut acc = get_accounting(&e, id);
        if acc.status != InvoiceStatus::Funded {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        acc.status = InvoiceStatus::Late;
        put_accounting(&e, &acc);
        registry_status_call(&e, "mark_late", id);
        RiskEvent { id, kind: symbol_short!("late"), amount: 0 }.publish(&e);
    }

    pub fn mark_default(e: Env, id: u64) {
        config(&e).ops.require_auth();
        let mut acc = get_accounting(&e, id);
        if acc.status != InvoiceStatus::Funded && acc.status != InvoiceStatus::Late {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        let write_down = (acc.advance - acc.repaid_principal) + (acc.accrued - acc.repaid_income);
        acc.write_down = write_down;
        acc.status = InvoiceStatus::Defaulted;
        put_accounting(&e, &acc);
        registry_status_call(&e, "mark_default", id);
        let snap = derive(&e);
        cap_senior(&e, &snap);
        RiskEvent { id, kind: symbol_short!("default"), amount: write_down }.publish(&e);
    }

    /// Keeper-only TTL top-up for open invoice positions.
    pub fn extend_ttls(e: Env) {
        config(&e).keeper.require_auth();
        for id in accounting_ids(&e).iter() {
            let acc = get_accounting(&e, id);
            if acc.status == InvoiceStatus::Funded || acc.status == InvoiceStatus::Late {
                e.storage().persistent().extend_ttl(
                    &PoolDataKey::Accounting(id),
                    TTL_THRESHOLD,
                    TTL_EXTEND,
                );
            }
        }
    }

    pub fn run_keeper(e: Env) {
        config(&e).keeper.require_auth();
        let now = e.ledger().timestamp();
        let cfg = config(&e);
        for id in accounting_ids(&e).iter() {
            let mut acc = get_accounting(&e, id);
            if acc.status != InvoiceStatus::Funded && acc.status != InvoiceStatus::Late {
                continue;
            }
            let record = registry_invoice(&e, id);
            let past = now.saturating_sub(record.due_date) / SECONDS_PER_DAY;
            if past >= u64::from(cfg.default_after_days) {
                let write_down = (acc.advance - acc.repaid_principal) + (acc.accrued - acc.repaid_income);
                acc.write_down = write_down;
                acc.status = InvoiceStatus::Defaulted;
                put_accounting(&e, &acc);
                registry_status_call(&e, "mark_default", id);
                RiskEvent { id, kind: symbol_short!("default"), amount: write_down }.publish(&e);
            } else if past >= u64::from(cfg.late_after_days) && acc.status == InvoiceStatus::Funded {
                acc.status = InvoiceStatus::Late;
                put_accounting(&e, &acc);
                registry_status_call(&e, "mark_late", id);
                RiskEvent { id, kind: symbol_short!("late"), amount: 0 }.publish(&e);
            }
        }
    }

    pub fn snapshot(e: Env) -> Snapshot {
        derive(&e)
    }

    pub fn get_request(e: Env, id: u64) -> Request {
        get_request(&e, id)
    }

    pub fn get_accounting(e: Env, id: u64) -> InvoiceAccounting {
        get_accounting(&e, id)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{
        contract, contractimpl, symbol_short, BytesN,
        testutils::{Address as _, Ledger as _},
    };

    #[contract]
    pub struct MockVault;

    #[contractimpl]
    impl MockVault {
        pub fn mint(e: Env, to: Address, amount: i128) {
            let key = (symbol_short!("bal"), to);
            let current: i128 = e.storage().persistent().get(&key).unwrap_or(0);
            e.storage().persistent().set(&key, &(current + amount));
        }
        pub fn burn(e: Env, from: Address, amount: i128) {
            let key = (symbol_short!("bal"), from);
            let current: i128 = e.storage().persistent().get(&key).unwrap_or(0);
            e.storage().persistent().set(&key, &(current - amount));
        }
        pub fn set_allowed(_e: Env, _who: Address, _allowed: bool) {}
        pub fn balance(e: Env, who: Address) -> i128 {
            e.storage()
                .persistent()
                .get(&(symbol_short!("bal"), who))
                .unwrap_or(0)
        }
    }

    #[contract]
    pub struct MockToken;

    #[contractimpl]
    impl MockToken {
        pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            let from_key = (symbol_short!("bal"), from.clone());
            let to_key = (symbol_short!("bal"), to.clone());
            let from_balance: i128 = e.storage().persistent().get(&from_key).unwrap_or(0);
            let to_balance: i128 = e.storage().persistent().get(&to_key).unwrap_or(0);
            e.storage().persistent().set(&from_key, &(from_balance - amount));
            e.storage().persistent().set(&to_key, &(to_balance + amount));
        }
        pub fn mint(e: Env, to: Address, amount: i128) {
            let key = (symbol_short!("bal"), to);
            let current: i128 = e.storage().persistent().get(&key).unwrap_or(0);
            e.storage().persistent().set(&key, &(current + amount));
        }
        pub fn balance(e: Env, who: Address) -> i128 {
            e.storage()
                .persistent()
                .get(&(symbol_short!("bal"), who))
                .unwrap_or(0)
        }
    }

    #[contract]
    pub struct MockRegistry;

    #[contractimpl]
    impl MockRegistry {
        pub fn seed(e: Env, record: InvoiceRecord) {
            e.storage()
                .persistent()
                .set(&(symbol_short!("rec"), record.id), &record);
        }
        pub fn get_invoice(e: Env, id: u64) -> InvoiceRecord {
            e.storage()
                .persistent()
                .get(&(symbol_short!("rec"), id))
                .unwrap()
        }
        pub fn mark_funded(_e: Env, _pool: Address, _id: u64, _amount: i128) {}
        pub fn post_repayment(_e: Env, _pool: Address, _id: u64, _amount: i128) {}
        pub fn post_recovery(_e: Env, _pool: Address, _id: u64, _amount: i128) {}
        pub fn mark_late(_e: Env, _pool: Address, _id: u64) {}
        pub fn mark_default(_e: Env, _pool: Address, _id: u64) {}
    }

    pub(crate) struct Setup<'a> {
        pub(crate) e: Env,
        pub(crate) client: PoolClient<'a>,
        pub(crate) registry: MockRegistryClient<'a>,
        pub(crate) token: MockTokenClient<'a>,
        pub(crate) originator: Address,
        pub(crate) investor: Address,
        pub(crate) ops: Address,
        pub(crate) payout: Address,
    }

    pub(crate) fn setup() -> Setup<'static> {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(1_700_000_000);
        let admin = Address::generate(&e);
        let originator = Address::generate(&e);
        let ops = Address::generate(&e);
        let keeper = Address::generate(&e);
        let investor = Address::generate(&e);
        let asset = e.register(MockToken, ());
        let token = MockTokenClient::new(&e, &asset);
        token.mint(&investor, &(2_000_000 * SCALE));
        token.mint(&originator, &(2_000_000 * SCALE));
        token.mint(&ops, &(2_000_000 * SCALE));
        let senior = e.register(MockVault, ());
        let junior = e.register(MockVault, ());
        let registry = e.register(MockRegistry, ());
        let payout = Address::generate(&e);
        let cfg = PoolConfig {
            id: String::from_str(&e, "test-pool"),
            asset,
            originator: originator.clone(),
            admin: admin.clone(),
            ops: ops.clone(),
            keeper,
            advance_rate_bps: 8_500,
            discount_rate_bps: 1_200,
            senior_target_rate_bps: 1_000,
            servicing_fee_bps: 100,
            protocol_fee_bps: 50,
            cycle_days: 30,
            min_tenor_days: 30,
            max_tenor_days: 90,
            min_junior_ratio_bps: 1_500,
            late_after_days: 30,
            default_after_days: 90,
            late_threshold_count: 2,
            concentration_cap_bps: 3_500,
            deposit_cap_per_wallet: 2_000_000 * SCALE,
            approved_shippers: Vec::from_array(&e, [String::from_str(&e, "SHIP-A")]),
            payout_address: payout.clone(),
            servicer_address: Address::generate(&e),
            protocol_address: Address::generate(&e),
        };
        let pool = e.register(Pool, (cfg, senior, junior, registry.clone()));
        Setup {
            e: e.clone(),
            client: PoolClient::new(&e, &pool),
            registry: MockRegistryClient::new(&e, &registry),
            token,
            originator,
            investor,
            ops,
            payout,
        }
    }

    pub(crate) fn assert_invariants(client: &PoolClient<'_>) {
        let s = client.snapshot();
        assert!(s.cash >= 0);
        assert!(s.senior_value >= 0);
        assert!(s.junior_value >= 0);
        assert_eq!(s.senior_value + s.junior_value, s.pool_value);
        assert!(s.senior_price >= 0 && s.junior_price >= 0);
    }

    pub(crate) fn seed_invoice(s: &Setup<'_>, face_value: i128) {
        seed_invoice_id(s, 1, face_value);
    }

    pub(crate) fn seed_invoice_id(s: &Setup<'_>, id: u64, face_value: i128) {
        s.registry.seed(&InvoiceRecord {
            id,
            pool: s.client.address.clone(),
            originator: s.originator.clone(),
            seller_ref: String::from_str(&s.e, "Trucki"),
            shipper_id: String::from_str(&s.e, "SHIP-A"),
            invoice_number: String::from_str(&s.e, "INV-1"),
            face_value_local: face_value * 1_500,
            fx_rate: 1_500,
            face_value,
            issue_date: 1_700_000_000,
            due_date: 1_700_000_000 + 30 * 86_400,
            doc_hash: BytesN::from_array(&s.e, &[9u8; 32]),
            status: InvoiceStatus::Verified,
            advance: 0,
            repaid: 0,
        });
    }

    pub(crate) fn fund_pool(s: &Setup<'_>) {
        s.client.whitelist(&Vec::from_array(&s.e, [s.investor.clone(), s.originator.clone()]));
        s.client.request_deposit(&s.originator, &Tranche::Junior, &(200_000 * SCALE));
        s.client.request_deposit(&s.investor, &Tranche::Senior, &(800_000 * SCALE));
        s.client.close_epoch();
    }

    #[test]
    fn full_cycle_keeps_invariants() {
        let s = setup();
        fund_pool(&s);
        assert_invariants(&s.client);
        assert_eq!(s.token.balance(&s.client.address), 1_000_000 * SCALE);
        assert_eq!(s.token.balance(&s.investor), 1_200_000 * SCALE);
        let before = s.client.snapshot().pool_value;

        seed_invoice(&s, 100_000 * SCALE);
        let advance = s.client.fund_invoice(&1u64);
        assert_eq!(advance, 85_000 * SCALE);
        assert_eq!(s.client.snapshot().pool_value, before);
        assert_eq!(s.token.balance(&s.payout), 85_000 * SCALE);
        assert_eq!(s.token.balance(&s.client.address), 915_000 * SCALE);
        assert_invariants(&s.client);

        s.e.ledger().set_timestamp(1_700_000_000 + 30 * 86_400);
        let ops_before = s.token.balance(&s.ops);
        s.client.post_repayment(&1u64, &(100_000 * SCALE), &String::from_str(&s.e, "bank-1"));
        assert_eq!(ops_before - s.token.balance(&s.ops), 100_000 * SCALE);
        let after = s.client.snapshot();
        assert!(after.cash >= 85_000 * SCALE);
        assert_invariants(&s.client);

        s.client.request_withdraw(&s.investor, &Tranche::Senior, &(100_000 * SCALE));
        s.client.close_epoch();
        assert_invariants(&s.client);
    }

    #[test]
    fn late_default_and_recovery() {
        let s = setup();
        fund_pool(&s);
        seed_invoice(&s, 100_000 * SCALE);
        s.client.fund_invoice(&1u64);
        let before = s.client.snapshot();

        s.client.mark_late(&1u64);
        s.client.mark_default(&1u64);
        let after = s.client.snapshot();
        assert!(after.pool_value < before.pool_value);
        assert!(after.junior_value < before.junior_value);
        assert!(after.senior_value <= after.pool_value);
        assert_invariants(&s.client);

        s.client.post_recovery(&1u64, &(40_000 * SCALE), &String::from_str(&s.e, "rec-1"));
        assert_invariants(&s.client);
    }

    #[test]
    fn pause_blocks_funding_but_not_repayment() {
        let s = setup();
        fund_pool(&s);
        seed_invoice(&s, 100_000 * SCALE);
        let second = s.client.fund_invoice(&1u64);
        assert!(second > 0);
        s.registry.seed(&InvoiceRecord {
            id: 2,
            pool: s.client.address.clone(),
            originator: s.originator.clone(),
            seller_ref: String::from_str(&s.e, "Trucki"),
            shipper_id: String::from_str(&s.e, "SHIP-A"),
            invoice_number: String::from_str(&s.e, "INV-2"),
            face_value_local: 150_000 * 1_500,
            fx_rate: 1_500,
            face_value: 150_000 * SCALE,
            issue_date: 1_700_000_000,
            due_date: 1_700_000_000 + 30 * 86_400,
            doc_hash: BytesN::from_array(&s.e, &[8u8; 32]),
            status: InvoiceStatus::Verified,
            advance: 0,
            repaid: 0,
        });
        s.client.set_paused(&true);
        assert!(s.client.try_fund_invoice(&2u64).is_err());
        s.client.post_repayment(&1u64, &(100_000 * SCALE), &String::from_str(&s.e, "paid"));
        assert_invariants(&s.client);
    }

    #[test]
    fn upgrade_and_migration_check_version() {
        let s = setup();
        assert_eq!(s.client.storage_version(), 1);

        let wasm = soroban_sdk::Bytes::from_slice(
            &s.e,
            include_bytes!("../../target/wasm32v1-none/release/pool.wasm"),
        );
        let new_wasm = s.e.deployer().upload_contract_wasm(wasm);
        s.client.upgrade(&new_wasm);

        assert!(s.client.try_migrate(&1u32).is_err(), "stale version must be rejected");
        s.client.migrate(&2u32);
        assert_eq!(s.client.storage_version(), 2);
        assert_invariants(&s.client);
    }
}

#[cfg(test)]
mod property_test {
    use super::test::{assert_invariants, fund_pool, seed_invoice_id, setup};
    use super::*;
    use soroban_sdk::{testutils::Ledger as _, String};

    #[test]
    fn randomized_operations_keep_invariants() {
        let s = setup();
        fund_pool(&s);

        let mut rng = 12_345u64;
        let mut next = || {
            rng = rng.wrapping_mul(1_103_515_245).wrapping_add(12_345);
            rng
        };

        for id in 2..12u64 {
            let face = i128::from(50_000u64 + (next() % 100_000)) * SCALE;
            seed_invoice_id(&s, id, face);
        }

        for round in 0u64..12 {
            s.e.ledger().set_timestamp(1_700_000_000 + round * 10 * 86_400);
            let id = 2 + (round % 10);
            if s.client.try_get_accounting(&id).is_err() {
                let _ = s.client.try_fund_invoice(&id);
            } else {
                let acc = s.client.get_accounting(&id);
                if acc.status == InvoiceStatus::Funded || acc.status == InvoiceStatus::Late {
                    let amount = (acc.advance - acc.repaid_principal) / 2;
                    if amount > 0 {
                        s.client.post_repayment(&id, &amount, &String::from_str(&s.e, "partial"));
                    }
                }
            }
            if round % 3 == 0 {
                s.client.close_epoch();
            }
            assert_invariants(&s.client);
        }

        let snap = s.client.snapshot();
        assert!(snap.epoch >= 4);
        assert!(snap.pool_value > 0);
    }
}

#[cfg(test)]
#[path = "differential_test.rs"]
mod differential_test;
