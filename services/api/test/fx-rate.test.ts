import test from 'node:test';
import assert from 'node:assert/strict';
import { currentFxRate } from '../src/fx-rate.ts';

test('live FX quote is rounded, attributed and cached', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (input: any) => {
    calls++;
    const url = String(input);
    if (url.includes('tlt.ng')) {
      return new Response(JSON.stringify({
        data: { usdt: { mid: 1442.25 } },
        meta: { source: 'tlt.ng', updated: '2026-11-27T15:00:00.000Z' },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 500 });
  }) as typeof fetch;

  try {
    const quote = await currentFxRate(true);
    assert.equal(quote.rate, 1442);
    assert.equal(quote.rawRate, 1442.25);
    assert.equal(quote.source, 'TLT Nigeria P2P mid');
    assert.equal(calls, 1);

    const cached = await currentFxRate();
    assert.equal(cached.rate, 1442);
    assert.equal(calls, 1, 'second read should use cache');
  } finally {
    globalThis.fetch = original;
  }
});
