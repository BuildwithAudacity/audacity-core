// Fixed-point helpers. Amounts are integer smallest units; BigInt mirrors i128.

export const POOL_DECIMALS = 7n;
export const SCALE = 10n ** POOL_DECIMALS;
export const BPS = 10000n;
export const DAYS_PER_YEAR = 365n;

export function ceilDiv(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error('ceilDiv: divisor must be positive');
  return a >= 0n ? (a + b - 1n) / b : -((-a + b - 1n) / b);
}

/** Basis points, rounded down. Used where the pool pays out. */
export function bpsDown(amount: bigint, rateBps: bigint): bigint {
  return (amount * rateBps) / BPS;
}

/** Basis points, rounded up. Used where the pool earns. */
export function bpsUp(amount: bigint, rateBps: bigint): bigint {
  return ceilDiv(amount * rateBps, BPS);
}

/** amount * rateBps * days / (10000 * 365), rounded down. */
export function annualDown(amount: bigint, rateBps: bigint, days: number): bigint {
  return (amount * rateBps * BigInt(days)) / (BPS * DAYS_PER_YEAR);
}

/** Convert a human decimal string to integer smallest units. */
export function toUnits(value: string, decimals = 7): bigint {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [whole, frac = ''] = raw.split('.');
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(frac)) throw new Error(`toUnits: bad value ${value}`);
  if (frac.length > decimals) throw new Error(`toUnits: too many decimals ${value}`);
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals));
  return negative ? -units : units;
}

/** Format integer smallest units as a human decimal string. */
export function toHuman(value: bigint, decimals = 7): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = abs % scale;
  const out = frac === 0n ? whole.toString() : `${whole}.${frac.toString().padStart(decimals, '0').replace(/0+$/, '')}`;
  return negative ? `-${out}` : out;
}

/** NGN local units -> pool asset units, rounding down (pool's favour). */
export function localToPool(local: bigint, fxRate: bigint, poolDecimals = 7): bigint {
  if (fxRate <= 0n) throw new Error('fxRate must be positive');
  return (local * 10n ** BigInt(poolDecimals)) / fxRate;
}

export function min(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function max(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}
