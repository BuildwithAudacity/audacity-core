/** Stellar amounts are integers in 7-decimal units. UI works in human units. */

export function toSmallestUnits(value: string): string | null {
  if (!/^\d+(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const padded = fraction.padEnd(7, '0').slice(0, 7);
  return (BigInt(whole) * 10_000_000n + BigInt(padded)).toString();
}

export function fromSmallestUnits(value: unknown, fractionDigits = 4): string {
  try {
    const n = Number(BigInt(String(value ?? 0))) / 10_000_000;
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: fractionDigits }).format(n);
  } catch { return '0'; }
}
