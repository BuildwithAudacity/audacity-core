// Executes the shared scenario JSON against the Soroban pool contract and compares
// every recorded snapshot and invoice with the output of the TS reference model.

extern crate std;

use super::test::{MockRegistryClient, MockVault};
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    BytesN, String as SorobanString, Vec,
};
// Alias so the test can use std::String without colliding with the SDK String.
use shared::local_to_pool;
use std::{borrow::ToOwned, collections::BTreeMap, fs, string::String as StdString};

const BASE: u64 = 1_700_000_000;
const SCALE_I: i128 = SCALE;

fn jstr(v: &serde_json::Value, key: &str) -> StdString {
    v.get(key).unwrap().as_str().unwrap().to_owned()
}

fn parse_units(s: &str) -> i128 {
    let (whole, frac_part) = match s.split_once('.') {
        Some((a, b)) => (a, b),
        None => (s, ""),
    };
    let mut frac = frac_part.to_owned();
    while frac.len() < 7 {
        frac.push('0');
    }
    frac.truncate(7);
    let w: i128 = whole.parse().unwrap();
    let f: i128 = if frac.is_empty() { 0 } else { frac.parse().unwrap() };
    w * SCALE_I + f
}

fn status_from(s: &str) -> InvoiceStatus {
    match s {
        "Registered" => InvoiceStatus::Registered,
        "Verified" => InvoiceStatus::Verified,
        "Funded" => InvoiceStatus::Funded,
        "Late" => InvoiceStatus::Late,
        "Defaulted" => InvoiceStatus::Defaulted,
        "Repaid" => InvoiceStatus::Repaid,
        "Rejected" => InvoiceStatus::Rejected,
        other => panic!("unknown status {other}"),
    }
}

fn tranche_from(s: &str) -> Tranche {
    match s {
        "senior" => Tranche::Senior,
        "junior" => Tranche::Junior,
        other => panic!("unknown tranche {other}"),
    }
}

#[test]
fn contract_matches_reference_model() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap();
    let scenario: serde_json::Value = serde_json::from_str(
        &fs::read_to_string(root.join("demo/scenarios/differential.json")).unwrap(),
    )
    .unwrap();
    let expected: serde_json::Value = serde_json::from_str(
        &fs::read_to_string(root.join("demo/differential/expected.json")).unwrap(),
    )
    .unwrap();

    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(BASE);

    let admin = Address::generate(&e);
    let originator = Address::generate(&e);
    let ops = Address::generate(&e);
    let keeper = Address::generate(&e);
    let asset = e.register(super::test::MockToken, ());
    let token = super::test::MockTokenClient::new(&e, &asset);
    token.mint(&originator, &(1_000_000 * SCALE));
    token.mint(&ops, &(1_000_000 * SCALE));
    let senior_vault = e.register(MockVault, ());
    let junior_vault = e.register(MockVault, ());
    let registry = e.register(super::test::MockRegistry, ());
    let registry_client = MockRegistryClient::new(&e, &registry);

    let c = &scenario["config"];
    let shippers: StdString = StdString::new();
    let mut shipper_vec = Vec::<soroban_sdk::String>::new(&e);
    for s in c["shippers"].as_array().unwrap() {
        shipper_vec.push_back(SorobanString::from_str(&e, s.as_str().unwrap()));
    }
    let _ = shippers;

    let cfg = PoolConfig {
        id: SorobanString::from_str(&e, "differential-cycle"),
        asset,
        originator: originator.clone(),
        admin: admin.clone(),
        ops: ops.clone(),
        keeper,
        advance_rate_bps: jstr(c, "advanceRateBps").parse().unwrap(),
        discount_rate_bps: jstr(c, "discountRateBps").parse().unwrap(),
        senior_target_rate_bps: jstr(c, "seniorTargetRateBps").parse().unwrap(),
        servicing_fee_bps: jstr(c, "servicingFeeBps").parse().unwrap(),
        protocol_fee_bps: jstr(c, "protocolFeeBps").parse().unwrap(),
        cycle_days: c["cycleDays"].as_u64().unwrap() as u32,
        min_tenor_days: c["minTenorDays"].as_u64().unwrap() as u32,
        max_tenor_days: c["maxTenorDays"].as_u64().unwrap() as u32,
        min_junior_ratio_bps: jstr(c, "minJuniorRatioBps").parse().unwrap(),
        late_after_days: c["lateAfterDays"].as_u64().unwrap() as u32,
        default_after_days: c["defaultAfterDays"].as_u64().unwrap() as u32,
        late_threshold_count: c["lateThresholdCount"].as_u64().unwrap() as u32,
        concentration_cap_bps: jstr(c, "concentrationCapBps").parse().unwrap(),
        deposit_cap_per_wallet: jstr(c, "depositCap").parse().unwrap(),
        approved_shippers: shipper_vec,
        payout_address: Address::generate(&e),
        servicer_address: Address::generate(&e),
        protocol_address: Address::generate(&e),
    };
    let pool = e.register(Pool, (cfg.clone(), senior_vault, junior_vault, registry.clone()));
    let client = PoolClient::new(&e, &pool);

    let mut wallets: BTreeMap<StdString, Address> = BTreeMap::new();
    let mut get_wallet = |name: &str| -> Address {
        if let Some(addr) = wallets.get(name) {
            return addr.clone();
        }
        let addr = Address::generate(&e);
        token.mint(&addr, &(1_000_000 * SCALE));
        wallets.insert(name.to_owned(), addr.clone());
        addr
    };
    let mut face_values: BTreeMap<u64, i128> = BTreeMap::new();
    let mut actual_snapshots: std::vec::Vec<(StdString, Snapshot)> = std::vec::Vec::new();
    let mut current_day = 0u64;

    for op in scenario["operations"].as_array().unwrap() {
        let day = op["day"].as_u64().unwrap();
        if day != current_day {
            e.ledger().set_timestamp(BASE + day * 86_400);
            current_day = day;
        }
        match jstr(op, "op").as_str() {
            "whitelist" => {
                let mut list = Vec::<Address>::new(&e);
                for w in op["wallets"].as_array().unwrap() {
                    let addr = get_wallet(w.as_str().unwrap());
                    list.push_back(addr);
                }
                client.whitelist(&list);
            }
            "deposit" => {
                let addr = get_wallet(&jstr(op, "wallet"));
                client.request_deposit(
                    &addr,
                    &tranche_from(&jstr(op, "tranche")),
                    &jstr(op, "amount").parse::<i128>().unwrap(),
                );
            }
            "withdraw" => {
                let addr = get_wallet(&jstr(op, "wallet"));
                client.request_withdraw(
                    &addr,
                    &tranche_from(&jstr(op, "tranche")),
                    &jstr(op, "shares").parse::<i128>().unwrap(),
                );
            }
            "closeEpoch" => {
                let snapshot = client.close_epoch();
                actual_snapshots.push((op.get("label").map(|v| v.as_str().unwrap().to_owned()).unwrap_or_default(), snapshot));
            }
            "register" => {
                let id = op["id"].as_u64().unwrap();
                let face_local: i128 = jstr(op, "faceLocal").parse().unwrap();
                face_values.insert(id, face_local);
                registry_client.seed(&InvoiceRecord {
                    id,
                    pool: pool.clone(),
                    originator: originator.clone(),
                    seller_ref: SorobanString::from_str(&e, &jstr(op, "seller")),
                    shipper_id: SorobanString::from_str(&e, &jstr(op, "shipper")),
                    invoice_number: SorobanString::from_str(&e, &jstr(op, "number")),
                    face_value_local: face_local,
                    fx_rate: 0,
                    face_value: 0,
                    issue_date: BASE,
                    due_date: BASE + op["dueDay"].as_u64().unwrap() * 86_400,
                    doc_hash: BytesN::from_array(&e, &[id as u8; 32]),
                    status: InvoiceStatus::Verified,
                    advance: 0,
                    repaid: 0,
                });
            }
            "verify" => {
                let id = op["id"].as_u64().unwrap();
                let fx: i128 = jstr(op, "fxRate").parse().unwrap();
                let face = local_to_pool(*face_values.get(&id).unwrap(), fx).unwrap();
                let record = registry_client.get_invoice(&id);
                registry_client.seed(&InvoiceRecord {
                    fx_rate: fx,
                    face_value: face,
                    ..record
                });
            }
            "fund" => {
                client.fund_invoice(&op["id"].as_u64().unwrap());
            }
            "repay" => {
                let id = op["id"].as_u64().unwrap();
                let fx: i128 = jstr(op, "fxRate").parse().unwrap();
                let amount = local_to_pool(*face_values.get(&id).unwrap(), fx).unwrap();
                client.post_repayment(
                    &id,
                    &amount,
                    &SorobanString::from_str(&e, "differential"),
                );
            }
            "markLate" => client.mark_late(&op["id"].as_u64().unwrap()),
            "markDefault" => client.mark_default(&op["id"].as_u64().unwrap()),
            "recover" => client.post_recovery(
                &op["id"].as_u64().unwrap(),
                &jstr(op, "amount").parse::<i128>().unwrap(),
                &SorobanString::from_str(&e, "differential"),
            ),
            other => panic!("unknown op {other}"),
        }
    }

    assert_eq!(
        actual_snapshots.len(),
        expected["snapshots"].as_array().unwrap().len()
    );
    for ((label, actual), exp) in actual_snapshots.iter().zip(expected["snapshots"].as_array().unwrap()) {
        assert_eq!(label, &jstr(exp, "label"));
        assert_eq!(actual.epoch as i128, jstr(exp, "epoch").parse::<i128>().unwrap());
        assert_eq!(actual.pool_value, parse_units(&jstr(exp, "poolValue")), "pool value at {label}");
        assert_eq!(actual.cash, parse_units(&jstr(exp, "cash")), "cash at {label}");
        assert_eq!(actual.senior_value, parse_units(&jstr(exp, "seniorValue")), "senior at {label}");
        assert_eq!(actual.junior_value, parse_units(&jstr(exp, "juniorValue")), "junior at {label}");
        assert_eq!(actual.senior_price, parse_units(&jstr(exp, "seniorPrice")), "senior price at {label}");
        assert_eq!(actual.junior_price, parse_units(&jstr(exp, "juniorPrice")), "junior price at {label}");
        assert_eq!(actual.senior_supply, parse_units(&jstr(exp, "seniorSupply")));
        assert_eq!(actual.junior_supply, parse_units(&jstr(exp, "juniorSupply")));
    }

    for exp in expected["invoices"].as_array().unwrap() {
        let id = jstr(exp, "id").parse::<u64>().unwrap();
        let acc = client.get_accounting(&id);
        assert_eq!(acc.status, status_from(&jstr(exp, "status")), "invoice {id} status");
        assert_eq!(acc.advance, parse_units(&jstr(exp, "advance")), "invoice {id} advance");
        assert_eq!(acc.repaid_principal, parse_units(&jstr(exp, "principal")), "invoice {id} principal");
        assert_eq!(acc.repaid_income, parse_units(&jstr(exp, "income")), "invoice {id} income");
        assert_eq!(
            acc.servicing_fee + acc.protocol_fee,
            parse_units(&jstr(exp, "fees")),
            "invoice {id} fees"
        );
        assert_eq!(acc.holdback, parse_units(&jstr(exp, "holdback")), "invoice {id} holdback");
        assert_eq!(acc.write_down, parse_units(&jstr(exp, "writeDown")), "invoice {id} write-down");
    }

    let _ = cfg;
}
