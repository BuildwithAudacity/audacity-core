import test from 'node:test';
import assert from 'node:assert/strict';
import { toScVal } from '../src/server.ts';

test('enum arguments encode as a one-element vector of symbols', () => {
  const enumValue = toScVal({ type: 'enum', value: 'Senior' }) as {
    type: string;
    vec: Array<{ type: string; sym?: string | { bytes: Uint8Array } }>;
  };

  assert.equal(enumValue.type, 'scvVec');
  assert.equal(enumValue.vec.length, 1);
  assert.equal(enumValue.vec[0].type, 'scvSymbol');
  const sym = enumValue.vec[0].sym;
  const name = typeof sym === 'string' ? sym : Buffer.from(sym?.bytes ?? new Uint8Array()).toString();
  assert.equal(name, 'Senior');

  const symbol = toScVal({ type: 'symbol', value: 'Senior' }) as { type: string };
  assert.equal(symbol.type, 'scvSymbol');
  assert.notDeepEqual(enumValue, symbol);
});

test('every argument type used by the UI encodes without throwing', () => {
  const cases: Array<[string, unknown]> = [
    ['address', 'GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF'],
    ['bool', true],
    ['bytes32', '8d0f6a14035417e0a7c9add1e859921f37b330800f1f71e36b017436cbd14d11'],
    ['enum', 'Junior'],
    ['i128', '150000000'],
    ['u32', '45'],
    ['u64', '1700000000'],
    ['string', 'TRK-TEST'],
    ['symbol', 'Senior'],
    ['address[]', 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'],
    ['string[]', 'SHIP-A,SHIP-B'],
    ['struct', { id: { type: 'string', value: 'freight-pool-i' } }],
  ];
  for (const [type, value] of cases) {
    const encoded = toScVal({ type, value: value as never }) as object;
    assert.ok(encoded, `${type} produced no value`);
    assert.notEqual(Object.keys(encoded).length, 0, `${type} produced an empty value`);
  }
});

test('i128 arguments accept large integer strings', () => {
  const value = toScVal({ type: 'i128', value: '10000000000' }) as {
    i128: bigint | { hi: bigint; lo: bigint };
  };
  const raw = value.i128;
  const asBigInt = typeof raw === 'bigint' ? raw : (BigInt(raw.hi) << 64n) + BigInt(raw.lo);
  assert.equal(asBigInt, 10_000_000_000n);
});
