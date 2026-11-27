// Live NGN/USDT reference rate for ops to review before signing registry.verify.
// The API only suggests a number: the ops wallet still chooses the rate it signs.

export interface FxQuote {
  rate: number;              // whole NGN per USDT, ready for the contract's i128 fx_rate
  rawRate: number;           // unrounded value from the source
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  note: string;
  stale?: boolean;
  errors?: string[];
}

type Source = {
  name: string;
  url: string;
  note: string;
  pick: (json: any) => number;
};

const SOURCES: Source[] = [
  {
    name: 'TLT Nigeria P2P mid',
    url: 'https://tlt.ng/api/v1/naira',
    note: 'Nigerian USDT peer-to-peer mid rate; closest to what local sellers actually receive',
    pick: (j) => Number(j?.data?.usdt?.mid),
  },
  {
    name: 'CoinGecko',
    url: 'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=ngn',
    note: 'CoinGecko keyless public endpoint (attribution required)',
    pick: (j) => Number(j?.tether?.ngn),
  },
  {
    name: 'Coinbase',
    url: 'https://api.coinbase.com/v2/exchange-rates?currency=USDT',
    note: 'Coinbase spot exchange rate',
    pick: (j) => Number(j?.data?.rates?.NGN),
  },
];

const TTL_MS = 60_000;
let cached: { at: number; quote: FxQuote } | undefined;

async function fetchJson(url: string): Promise<any> {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Return a fresh (or recently cached) NGN/USDT rate, trying each source in order. */
export async function currentFxRate(refresh = false): Promise<FxQuote> {
  if (!refresh && cached && Date.now() - cached.at < TTL_MS) return cached.quote;

  const errors: string[] = [];
  for (const source of SOURCES) {
    try {
      const rawRate = source.pick(await fetchJson(source.url));
      if (!Number.isFinite(rawRate) || rawRate < 100 || rawRate > 1_000_000) {
        throw new Error(`implausible rate: ${rawRate}`);
      }
      const quote: FxQuote = {
        rate: Math.round(rawRate),
        rawRate,
        source: source.name,
        sourceUrl: source.url,
        fetchedAt: new Date().toISOString(),
        note: source.note,
      };
      cached = { at: Date.now(), quote };
      return quote;
    } catch (error) {
      errors.push(`${source.name}: ${String(error)}`);
    }
  }

  if (cached) return { ...cached.quote, stale: true, errors };
  throw new Error(`no FX source available (${errors.join('; ')})`);
}
