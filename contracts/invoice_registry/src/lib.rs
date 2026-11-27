#![no_std]
// The generated contract client mirrors the onchain function signature.
#![allow(clippy::too_many_arguments)]

//! Global invoice registry: duplicate detection across all pools, status and originator stats.

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, panic_with_error, symbol_short,
    Address, Bytes, BytesN, ContractExecutable, Env, String, Symbol, Vec,
};
use shared::{local_to_pool, Error, InvoiceRecord, InvoiceStatus, OriginatorStats};

#[contract]
pub struct InvoiceRegistry;

const ADMIN: Symbol = symbol_short!("admin");
const OPS: Symbol = symbol_short!("ops");
const FACTORY: Symbol = symbol_short!("factory");
const NEXT_ID: Symbol = symbol_short!("next_id");
const IDS: Symbol = symbol_short!("ids");
const INITIALIZED: Symbol = symbol_short!("init");
const STORAGE_VERSION: Symbol = symbol_short!("version");

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 200_000;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceRegistered {
    #[topic]
    pub id: u64,
    #[topic]
    pub pool: Address,
    pub originator: Address,
    pub seller_ref: String,
    pub shipper_id: String,
    pub invoice_number: String,
    pub face_value_local: i128,
    pub issue_date: u64,
    pub due_date: u64,
    pub doc_hash: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceVerified {
    #[topic]
    pub id: u64,
    pub fx_rate: i128,
    pub face_value: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceStatusChanged {
    #[topic]
    pub id: u64,
    pub status: InvoiceStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RegistryDataKey {
    Invoice(u64),
    Duplicate(BytesN<32>),
}

fn invoice_key(id: u64) -> RegistryDataKey {
    RegistryDataKey::Invoice(id)
}

fn duplicate_key(hash: BytesN<32>) -> RegistryDataKey {
    RegistryDataKey::Duplicate(hash)
}

fn persist(e: &Env, key: &RegistryDataKey, record: &InvoiceRecord) {
    e.storage().persistent().set(key, record);
    e.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

fn get_invoice_internal(e: &Env, id: u64) -> InvoiceRecord {
    e.storage()
        .persistent()
        .get(&invoice_key(id))
        .unwrap_or_else(|| panic_with_error!(e, Error::UnknownInvoice))
}

fn assert_pool(e: &Env, pool: &Address, record: &InvoiceRecord) {
    if pool != &record.pool {
        panic_with_error!(e, Error::Unauthorized);
    }
    pool.require_auth();
}

fn duplicate_hash(
    e: &Env,
    shipper_id: &String,
    invoice_number: &String,
    seller_ref: &String,
) -> BytesN<32> {
    let mut bytes = Bytes::new(e);
    bytes.append(&shipper_id.to_bytes());
    bytes.extend_from_slice(b"|");
    bytes.append(&invoice_number.to_bytes());
    bytes.extend_from_slice(b"|");
    bytes.append(&seller_ref.to_bytes());
    e.crypto().sha256(&bytes).into()
}

#[contractimpl]
impl InvoiceRegistry {
    pub fn __constructor(e: Env, admin: Address, ops: Address, factory: Address) {
        if e.storage().instance().has(&INITIALIZED) {
            panic_with_error!(&e, Error::AlreadyInitialized);
        }
        e.storage().instance().set(&ADMIN, &admin);
        e.storage().instance().set(&OPS, &ops);
        e.storage().instance().set(&FACTORY, &factory);
        e.storage().instance().set(&NEXT_ID, &0u64);
        e.storage().instance().set(&IDS, &Vec::<u64>::new(&e));
        e.storage().instance().set(&INITIALIZED, &true);
        e.storage().instance().set(&STORAGE_VERSION, &1u32);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    /// An originator registers one invoice against its own pool. Duplicate keys fail globally.
    pub fn register(
        e: Env,
        pool: Address,
        originator: Address,
        seller_ref: String,
        shipper_id: String,
        invoice_number: String,
        face_value_local: i128,
        issue_date: u64,
        due_date: u64,
        doc_hash: BytesN<32>,
    ) -> u64 {
        originator.require_auth();
        if face_value_local <= 0 || issue_date >= due_date {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        let tenor_days = (due_date - issue_date) / 86_400;
        if tenor_days == 0 || tenor_days > 90 {
            panic_with_error!(&e, Error::InvalidConfig);
        }
        let hash = duplicate_hash(&e, &shipper_id, &invoice_number, &seller_ref);
        let key = duplicate_key(hash);
        if e.storage().persistent().has(&key) {
            panic_with_error!(&e, Error::DuplicateInvoice);
        }
        e.storage().persistent().set(&key, &true);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);

        let id: u64 = e.storage().instance().get(&NEXT_ID).unwrap_or(0);
        let record = InvoiceRecord {
            id,
            pool: pool.clone(),
            originator: originator.clone(),
            seller_ref,
            shipper_id: shipper_id.clone(),
            invoice_number,
            face_value_local,
            fx_rate: 0,
            face_value: 0,
            issue_date,
            due_date,
            doc_hash,
            status: InvoiceStatus::Registered,
            advance: 0,
            repaid: 0,
        };
        persist(&e, &invoice_key(id), &record);
        e.storage().instance().set(&NEXT_ID, &(id + 1));
        let mut ids: Vec<u64> = e.storage().instance().get(&IDS).unwrap_or_else(|| Vec::new(&e));
        ids.push_back(id);
        e.storage().instance().set(&IDS, &ids);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        InvoiceRegistered {
            id,
            pool,
            originator,
            seller_ref: record.seller_ref.clone(),
            shipper_id: record.shipper_id.clone(),
            invoice_number: record.invoice_number.clone(),
            face_value_local: record.face_value_local,
            issue_date: record.issue_date,
            due_date: record.due_date,
            doc_hash: record.doc_hash.clone(),
        }.publish(&e);
        id
    }

    /// Ops confirms documents and fixes the NGN/USDT rate; all pool-side amounts become USDT.
    pub fn verify(e: Env, id: u64, fx_rate: i128) {
        let ops: Address = e.storage().instance().get(&OPS).expect("ops not set");
        ops.require_auth();
        if fx_rate <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        let mut record = get_invoice_internal(&e, id);
        if record.status != InvoiceStatus::Registered {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        record.fx_rate = fx_rate;
        record.face_value = local_to_pool(record.face_value_local, fx_rate)
            .unwrap_or_else(|_| panic_with_error!(&e, Error::MathOverflow));
        record.status = InvoiceStatus::Verified;
        persist(&e, &invoice_key(id), &record);
        InvoiceVerified { id, fx_rate, face_value: record.face_value }.publish(&e);
    }

    pub fn reject(e: Env, id: u64) {
        let ops: Address = e.storage().instance().get(&OPS).expect("ops not set");
        ops.require_auth();
        let mut record = get_invoice_internal(&e, id);
        if record.status != InvoiceStatus::Registered && record.status != InvoiceStatus::Verified {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        record.status = InvoiceStatus::Rejected;
        persist(&e, &invoice_key(id), &record);
        InvoiceStatusChanged { id, status: InvoiceStatus::Rejected }.publish(&e);
    }

    pub fn get_invoice(e: Env, id: u64) -> InvoiceRecord {
        get_invoice_internal(&e, id)
    }

    pub fn storage_version(e: Env) -> u32 {
        e.storage().instance().get(&STORAGE_VERSION).unwrap_or(1)
    }

    pub fn upgrade(e: Env, new_wasm: BytesN<32>) {
        let admin: Address = e.storage().instance().get(&ADMIN).expect("admin not set");
        admin.require_auth();
        e.deployer()
            .update_current_contract(ContractExecutable::Wasm(new_wasm));
    }

    pub fn migrate(e: Env, to_version: u32) {
        let admin: Address = e.storage().instance().get(&ADMIN).expect("admin not set");
        admin.require_auth();
        let current: u32 = e.storage().instance().get(&STORAGE_VERSION).unwrap_or(1);
        if to_version <= current {
            panic_with_error!(&e, Error::InvalidVersion);
        }
        e.storage().instance().set(&STORAGE_VERSION, &to_version);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    /// Pool-only state transitions. The invoker must be the pool recorded on the invoice.
    pub fn mark_funded(e: Env, pool: Address, id: u64, advance: i128) {
        let mut record = get_invoice_internal(&e, id);
        assert_pool(&e, &pool, &record);
        if record.status != InvoiceStatus::Verified || advance <= 0 {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        record.advance = advance;
        record.status = InvoiceStatus::Funded;
        persist(&e, &invoice_key(id), &record);
        InvoiceStatusChanged { id, status: InvoiceStatus::Funded }.publish(&e);
    }

    pub fn post_repayment(e: Env, pool: Address, id: u64, amount: i128) {
        let mut record = get_invoice_internal(&e, id);
        assert_pool(&e, &pool, &record);
        if amount <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        record.repaid = record
            .repaid
            .checked_add(amount)
            .unwrap_or_else(|| panic_with_error!(&e, Error::MathOverflow));
        record.status = InvoiceStatus::Repaid;
        persist(&e, &invoice_key(id), &record);
        InvoiceStatusChanged { id, status: InvoiceStatus::Repaid }.publish(&e);
    }

    /// Recovery after default stays Defaulted, with the additional amount recorded.
    pub fn post_recovery(e: Env, pool: Address, id: u64, amount: i128) {
        let mut record = get_invoice_internal(&e, id);
        assert_pool(&e, &pool, &record);
        if amount <= 0 || record.status != InvoiceStatus::Defaulted {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        record.repaid = record
            .repaid
            .checked_add(amount)
            .unwrap_or_else(|| panic_with_error!(&e, Error::MathOverflow));
        persist(&e, &invoice_key(id), &record);
        InvoiceStatusChanged { id, status: InvoiceStatus::Defaulted }.publish(&e);
    }

    pub fn mark_late(e: Env, pool: Address, id: u64) {
        let mut record = get_invoice_internal(&e, id);
        assert_pool(&e, &pool, &record);
        if record.status != InvoiceStatus::Funded {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        record.status = InvoiceStatus::Late;
        persist(&e, &invoice_key(id), &record);
        InvoiceStatusChanged { id, status: InvoiceStatus::Late }.publish(&e);
    }

    pub fn mark_default(e: Env, pool: Address, id: u64) {
        let mut record = get_invoice_internal(&e, id);
        assert_pool(&e, &pool, &record);
        if record.status != InvoiceStatus::Funded && record.status != InvoiceStatus::Late {
            panic_with_error!(&e, Error::InvalidStatus);
        }
        record.status = InvoiceStatus::Defaulted;
        persist(&e, &invoice_key(id), &record);
        InvoiceStatusChanged { id, status: InvoiceStatus::Defaulted }.publish(&e);
    }

    pub fn get_stats(e: Env, originator: Address) -> OriginatorStats {
        let ids: Vec<u64> = e.storage().instance().get(&IDS).unwrap_or_else(|| Vec::new(&e));
        let mut stats = OriginatorStats {
            funded: 0,
            repaid: 0,
            late: 0,
            defaulted: 0,
            funded_amount: 0,
        };
        for id in ids.iter() {
            let record = get_invoice_internal(&e, id);
            if record.originator != originator {
                continue;
            }
            match record.status {
                InvoiceStatus::Funded | InvoiceStatus::Late | InvoiceStatus::Defaulted | InvoiceStatus::Repaid => {
                    stats.funded += 1;
                    stats.funded_amount += record.advance;
                }
                _ => {}
            }
            match record.status {
                InvoiceStatus::Repaid => stats.repaid += 1,
                InvoiceStatus::Late => stats.late += 1,
                InvoiceStatus::Defaulted => stats.defaulted += 1,
                _ => {}
            }
        }
        stats
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    fn setup() -> (Env, Address, Address, Address, Address) {
        let e = Env::default();
        e.mock_all_auths();
        let admin = Address::generate(&e);
        let ops = Address::generate(&e);
        let factory = Address::generate(&e);
        let contract = e.register(
            InvoiceRegistry,
            (admin.clone(), ops.clone(), factory.clone()),
        );
        (e, admin, ops, factory, contract)
    }

    #[test]
    fn register_verify_and_stats() {
        let (e, _admin, _ops, _factory, contract) = setup();
        let client = InvoiceRegistryClient::new(&e, &contract);
        let pool = Address::generate(&e);
        let originator = Address::generate(&e);
        let due = 1_700_000_000u64 + 2_592_000u64;
        let hash = BytesN::from_array(&e, &[7u8; 32]);
        let id = client.register(
            &pool,
            &originator,
            &String::from_str(&e, "Trucki"),
            &String::from_str(&e, "SHIP-A"),
            &String::from_str(&e, "INV-1"),
            &150_000_000i128,
            &1_700_000_000u64,
            &due,
            &hash,
        );
        assert_eq!(id, 0);
        assert_eq!(client.get_invoice(&id).status, InvoiceStatus::Registered);
        client.verify(&id, &1_500i128);
        let record = client.get_invoice(&id);
        assert_eq!(record.status, InvoiceStatus::Verified);
        assert_eq!(record.face_value, 1_000_000_000_000);
        let stats = client.get_stats(&originator);
        assert_eq!(stats.funded, 0);
    }

    #[test]
    fn duplicate_rejected_across_any_pool() {
        let (e, _admin, _ops, _factory, contract) = setup();
        let client = InvoiceRegistryClient::new(&e, &contract);
        let pool = Address::generate(&e);
        let originator = Address::generate(&e);
        let due = 1_700_000_000u64 + 2_592_000u64;
        let seller = String::from_str(&e, "Trucki");
        let shipper = String::from_str(&e, "SHIP-A");
        let number = String::from_str(&e, "INV-1");
        let hash = BytesN::from_array(&e, &[1u8; 32]);
        client.register(
            &pool, &originator, &seller, &shipper, &number, &150_000_000i128,
            &1_700_000_000u64, &due, &hash,
        );
        let other_pool = Address::generate(&e);
        assert!(client
            .try_register(
                &other_pool, &originator, &seller, &shipper, &number, &150_000_000i128,
                &1_700_000_000u64, &due, &hash,
            )
            .is_err());
    }
}
