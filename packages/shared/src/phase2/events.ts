// Decodes Stellar RPC contract events into plain JSON for the indexer.
// Prefers the class-style ScVals from @stellar/stellar-sdk v17, with an XDR fallback.

export interface JsonEvent {
  id?: string;
  contract: string;
  name: string;
  topics: unknown[];
  value: unknown;
  ledger: number;
  txHash: string;
}

type Xdr = {
  ScVal: { fromXDR(base64: string, format: string): unknown };
  ScValType: Record<string, unknown>;
};

function bigintFromParts(parts: any): string {
  if (typeof parts === 'bigint' || typeof parts === 'number' || typeof parts === 'string') {
    return BigInt(parts).toString();
  }
  if (parts && typeof parts === 'object' && 'value' in parts) {
    return BigInt(parts.value as string | number | bigint).toString();
  }
  const hi = BigInt(parts?.hi?.toString?.() ?? 0);
  const lo = BigInt(parts?.lo?.toString?.() ?? 0);
  return (hi * (1n << 64n) + lo).toString();
}

export function makeDecoder(xdr: Xdr) {
  function js(value: unknown): unknown {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'object') return value;
    const v: any = value;

    // SDK v17 class-style ScVals (check this first: they also expose switch()).
    if (typeof v.type === 'string') {
      switch (v.type) {
        case 'scvSymbol': return String(v.sym ?? v.symbol ?? '');
        case 'scvString': return String(v.str ?? v.string ?? '');
        case 'scvAddress':
          return typeof v.address === 'object' && v.address !== null
            ? String(v.address.toJSON?.() ?? v.address)
            : String(v.address ?? '');
        case 'scvBool': return Boolean(v.bool);
        case 'scvU32': return Number(v.u32 ?? v.unsigned ?? 0);
        case 'scvI32': return Number(v.i32 ?? v.signed ?? 0);
        case 'scvU64': return bigintFromParts(v.u64 ?? v);
        case 'scvI64': return bigintFromParts(v.i64 ?? v);
        case 'scvI128': return bigintFromParts(v.i128 ?? v);
        case 'scvU128': return bigintFromParts(v.u128 ?? v);
        case 'scvBytes': {
          const raw = v.bytes;
          const encoded = typeof raw === 'string' ? raw : raw?.value;
          return typeof encoded === 'string'
            ? encoded
            : Buffer.from(encoded ?? new Uint8Array()).toString('hex');
        }
        case 'scvVec': return (v.vec ?? []).map(js);
        case 'scvMap':
          return Object.fromEntries((v.map ?? []).map((e: any) => [String(js(e.key)), js(e.val)]));
        case 'scvVoid': return null;
        default: return null;
      }
    }

    // XDR switch-style ScVals.
    if (typeof v.switch === 'function') {
      const tag = v.switch();
      switch (tag) {
        case xdr.ScValType.scvSymbol: return v.symbol().toString();
        case xdr.ScValType.scvString: return v.str().toString();
        case xdr.ScValType.scvAddress: return v.address().toString();
        case xdr.ScValType.scvBool: return v.b();
        case xdr.ScValType.scvU32: return Number(v.u32());
        case xdr.ScValType.scvI32: return Number(v.i32());
        case xdr.ScValType.scvU64: return v.u64().lo().toString();
        case xdr.ScValType.scvI64: return v.i64().lo().toString();
        case xdr.ScValType.scvI128:
        case xdr.ScValType.scvU128:
          return bigintFromParts(tag === xdr.ScValType.scvI128 ? v.i128() : v.u128());
        case xdr.ScValType.scvBytes: return Buffer.from(v.bytes() as Uint8Array).toString('hex');
        case xdr.ScValType.scvVec: return (v.vec() as unknown[]).map(js);
        case xdr.ScValType.scvMap:
          return Object.fromEntries(
            (v.map() as Array<{ key(): unknown; val(): unknown }>).map((e) => [String(js(e.key())), js(e.val())]),
          );
        default: return null;
      }
    }

    // Plain object from synthetic tests.
    if (Object.prototype.hasOwnProperty.call(v, 'symbol')) return String(v.symbol);
    if (Object.prototype.hasOwnProperty.call(v, 'address')) return String(v.address);
    if (Object.prototype.hasOwnProperty.call(v, 'string')) return String(v.string);
    if (Object.prototype.hasOwnProperty.call(v, 'bool')) return Boolean(v.bool);
    return value;
  }

  function asScVal(value: unknown): unknown {
    if (typeof value === 'string') return xdr.ScVal.fromXDR(value, 'base64');
    return value;
  }

  return function decodeEvent(raw: {
    contractId?: { toString(): string } | string;
    id?: string;
    topic?: unknown[];
    topics?: unknown[];
    value: unknown;
    ledger?: number;
    txHash?: string;
  }): JsonEvent {
    const topics = (raw.topic ?? raw.topics ?? []).map((t) => js(asScVal(t)));
    return {
      id: raw.id ? String(raw.id) : undefined,
      contract: typeof raw.contractId === 'string'
        ? raw.contractId
        : raw.contractId?.toString() ?? raw.id ?? '',
      name: String(topics[0] ?? 'unknown'),
      topics,
      value: js(asScVal(raw.value)),
      ledger: raw.ledger ?? 0,
      txHash: raw.txHash ?? '',
    };
  };
}
