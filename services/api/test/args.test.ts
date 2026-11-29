import test from 'node:test';
import assert from 'node:assert/strict';
import { toScVal } from '../src/server.ts';

test('enum arguments encode as a one-element vector of symbols', () => {
  const enumValue = toScVal({ type: 'enum', value: 'Senior' }) as {
    type: string;
    vec: Array<{ type: string; symbol?: string }>;
  };

  assert.equal(enumValue.type, 'scvVec');
  assert.equal(enumValue.vec.length, 1);
  assert.equal(enumValue.vec[0].type, 'scvSymbol');
  const sym = (enumValue.vec[0] as { sym?: string | { bytes: Uint8Array } }).sym;
  const name = typeof sym === 'string' ? sym : Buffer.from(sym?.bytes ?? new Uint8Array()).toString();
  assert.equal(name, 'Senior');

  // A bare symbol is a different Soroban type and traps enum decoders.
  const symbol = toScVal({ type: 'symbol', value: 'Senior' }) as { type: string };
  assert.equal(symbol.type, 'scvSymbol');
  assert.notDeepEqual(enumValue, symbol);
});

test('i128 arguments accept large integer strings', () => {
  const value = toScVal({ type: 'i128', value: '10000000000' }) as {
    i128: bigint | { hi: bigint; lo: bigint };
  };
  const raw = value.i128;
  const asBigInt = typeof raw === 'bigint' ? raw : (BigInt(raw.hi) << 64n) + BigInt(raw.lo);
  assert.equal(asBigInt, 10_000_000_000n);
});
