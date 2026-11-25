// Chain-free reference model for the Audacity pool accounting.
// This is an oracle for the Soroban contracts, not a production service.
// All pool-side amounts are bigint in the asset's smallest units (7 decimals).

export type Tranche = 'senior' | 'junior';

export type InvoiceStatus =
  | 'Registered'
  | 'Verified'
  | 'Funded'
  | 'Late'
  | 'Defaulted'
  | 'Repaid'
  | 'Rejected';

export interface PoolConfig {
  id: string;
  asset: string;
  originator: string;
  admin: string;
  ops: string;
  advanceRateBps: bigint;
  discountRateBps: bigint; // annual, on the advance
  seniorTargetRateBps: bigint; // annual
  servicingFeeBps: bigint; // on face value
  protocolFeeBps: bigint; // on face value
  cycleDays: number;
  minTenorDays: number;
  maxTenorDays: number;
  minJuniorRatioBps: bigint;
  lateAfterDays: number;
  defaultAfterDays: number;
  lateThresholdCount: number;
  concentrationCapBps: bigint;
  depositCapPerWallet: bigint;
  approvedShippers: string[];
}

export interface RegisterInput {
  originator: string;
  sellerRef: string;
  shipperId: string;
  invoiceNumber: string;
  faceValueLocal: bigint;
  issueDay: number;
  dueDay: number;
  docHash: string;
}

export interface Invoice {
  id: number;
  poolId: string;
  originator: string;
  sellerRef: string;
  shipperId: string;
  invoiceNumber: string;
  faceValueLocal: bigint; // whole NGN
  fxRate: bigint; // NGN per 1 USDT, fixed at verification
  faceValue: bigint; // pool asset units
  issueDay: number;
  dueDay: number;
  fundDay: number | null;
  docHash: string;
  status: InvoiceStatus;
  advance: bigint;
  discountTotal: bigint;
  discountAccrued: bigint;
  repaidPrincipal: bigint;
  repaidIncome: bigint;
  servicingFeePaid: bigint;
  protocolFeePaid: bigint;
  holdbackPaid: bigint;
  writeDown: bigint;
  daysOutstanding: number;
}

export interface Request {
  id: number;
  day: number;
  type: 'deposit' | 'withdraw';
  tranche: Tranche;
  wallet: string;
  amount: bigint; // deposit units, or shares for a withdrawal
  status: 'pending' | 'settled' | 'cancelled' | 'partial';
  filled: bigint;
}

export interface LedgerEvent {
  day: number;
  type: string;
  detail: string;
}

export interface EpochSnapshot {
  epoch: number;
  day: number;
  cash: bigint;
  advancesOutstanding: bigint;
  accruedIncome: bigint;
  poolValue: bigint;
  seniorValue: bigint;
  juniorValue: bigint;
  seniorPrice: bigint;
  juniorPrice: bigint;
  seniorSupply: bigint;
  juniorSupply: bigint;
}
