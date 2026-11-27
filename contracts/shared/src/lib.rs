#![no_std]

//! Shared types, fixed-point math and errors for the Audacity Soroban contracts.
//! Amounts are i128 in the pool asset's smallest units (7 decimals).

use soroban_sdk::{contracterror, contracttype, Address, BytesN, String, Vec};

pub const BPS: i128 = 10_000;
pub const DAYS_PER_YEAR: i128 = 365;
pub const POOL_SCALE: i128 = 10_000_000; // 7 decimals

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    MathOverflow = 100,
    InvalidAmount = 101,
    Unauthorized = 102,
    NotWhitelisted = 103,
    DuplicateInvoice = 104,
    InvalidStatus = 105,
    InvalidConfig = 106,
    Paused = 107,
    InsufficientCash = 108,
    LimitExceeded = 109,
    AlreadyInitialized = 110,
    UnknownInvoice = 111,
    UnsupportedAsset = 112,
    ZeroShares = 113,
    ZeroAssets = 114,
    InsufficientBalance = 115,
    InsufficientAllowance = 116,
    InvalidVersion = 117,
}

/// Rounded-down product: (a * b) / d. Mirrors the reference model's pool-favour rounding.
pub fn mul_div_down(a: i128, b: i128, d: i128) -> Result<i128, Error> {
    if d <= 0 {
        return Err(Error::InvalidAmount);
    }
    a.checked_mul(b)
        .ok_or(Error::MathOverflow)?
        .checked_div(d)
        .ok_or(Error::MathOverflow)
}

/// Rounded-up quotient: ceil(a / d), for amounts the pool receives.
pub fn ceil_div(a: i128, d: i128) -> Result<i128, Error> {
    if d <= 0 {
        return Err(Error::InvalidAmount);
    }
    a.checked_add(d - 1)
        .ok_or(Error::MathOverflow)?
        .checked_div(d)
        .ok_or(Error::MathOverflow)
}

pub fn min_signed(a: i128, b: i128) -> i128 {
    if a < b { a } else { b }
}

pub fn bps_down(amount: i128, rate_bps: i128) -> Result<i128, Error> {
    mul_div_down(amount, rate_bps, BPS)
}

pub fn bps_up(amount: i128, rate_bps: i128) -> Result<i128, Error> {
    ceil_div(
        amount.checked_mul(rate_bps).ok_or(Error::MathOverflow)?,
        BPS,
    )
}

pub fn annual_down(amount: i128, rate_bps: i128, days: u32) -> Result<i128, Error> {
    mul_div_down(
        amount
            .checked_mul(rate_bps)
            .ok_or(Error::MathOverflow)?,
        i128::from(days),
        BPS.checked_mul(DAYS_PER_YEAR).ok_or(Error::MathOverflow)?,
    )
}

/// Local currency units -> pool asset units at the fixed verification rate.
pub fn local_to_pool(local: i128, fx_rate: i128) -> Result<i128, Error> {
    if local < 0 || fx_rate <= 0 {
        return Err(Error::InvalidAmount);
    }
    mul_div_down(local, POOL_SCALE, fx_rate)
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Tranche {
    Senior,
    Junior,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum InvoiceStatus {
    Registered,
    Verified,
    Funded,
    Late,
    Defaulted,
    Repaid,
    Rejected,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolConfig {
    pub id: String,
    pub asset: Address,
    pub originator: Address,
    pub admin: Address,
    pub ops: Address,
    pub keeper: Address,
    pub advance_rate_bps: i128,
    pub discount_rate_bps: i128,
    pub senior_target_rate_bps: i128,
    pub servicing_fee_bps: i128,
    pub protocol_fee_bps: i128,
    pub cycle_days: u32,
    pub min_tenor_days: u32,
    pub max_tenor_days: u32,
    pub min_junior_ratio_bps: i128,
    pub late_after_days: u32,
    pub default_after_days: u32,
    pub late_threshold_count: u32,
    pub concentration_cap_bps: i128,
    pub deposit_cap_per_wallet: i128,
    pub approved_shippers: Vec<String>,
    pub payout_address: Address,
    pub servicer_address: Address,
    pub protocol_address: Address,
}

impl PoolConfig {
    /// Called by the factory at pool creation. Parameters are config, never code constants.
    pub fn validate(&self) -> Result<(), Error> {
        if self.advance_rate_bps < 0
            || self.advance_rate_bps > BPS
            || self.discount_rate_bps < 0
            || self.senior_target_rate_bps < 0
            || self.min_junior_ratio_bps < 0
            || self.min_junior_ratio_bps > BPS
            || self.servicing_fee_bps < 0
            || self.protocol_fee_bps < 0
            || self.concentration_cap_bps < 0
            || self.concentration_cap_bps > BPS
            || self.deposit_cap_per_wallet <= 0
            || self.cycle_days == 0
            || self.min_tenor_days == 0
            || self.max_tenor_days < self.min_tenor_days
            || self.max_tenor_days > 90
            || self.late_after_days == 0
            || self.default_after_days <= self.late_after_days
            || self.late_threshold_count == 0
        {
            return Err(Error::InvalidConfig);
        }
        Ok(())
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceRecord {
    pub id: u64,
    pub pool: Address,
    pub originator: Address,
    pub seller_ref: String,
    pub shipper_id: String,
    pub invoice_number: String,
    pub face_value_local: i128,
    pub fx_rate: i128,
    pub face_value: i128,
    pub issue_date: u64,
    pub due_date: u64,
    pub doc_hash: BytesN<32>,
    pub status: InvoiceStatus,
    pub advance: i128,
    pub repaid: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OriginatorStats {
    pub funded: u64,
    pub repaid: u64,
    pub late: u64,
    pub defaulted: u64,
    pub funded_amount: i128,
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;

    #[test]
    fn rounding_matches_reference_model() {
        assert_eq!(bps_down(100_000_000, 8_500).unwrap(), 85_000_000);
        assert_eq!(local_to_pool(150_000_000, 1_500).unwrap(), 1_000_000_000_000);
        assert_eq!(annual_down(85_000_000, 1_200, 30).unwrap() > 0, true);
        assert_eq!(ceil_div(1, 2).unwrap(), 1);
    }

    #[test]
    fn rejects_bad_inputs() {
        assert_eq!(local_to_pool(1, 0), Err(Error::InvalidAmount));
        assert_eq!(mul_div_down(1, 1, 0), Err(Error::InvalidAmount));
    }
}
