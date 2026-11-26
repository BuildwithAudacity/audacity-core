// Decodes Stellar RPC contract events into plain JSON for the indexer.
// Uses the xdr export from @stellar/stellar-sdk supplied by the consumer.

export interface JsonEvent {
  contract: string;
  name: string;
  topics: unknown[];
  value: unknown;
  ledger: number;
  txHash: string;
}

type Xdr = {
  ScVal: {
    fromXDR(base64: string, format: string): unknown;
  };
  ScValType: Record<string, unknown>;
};

export function makeDecoder(xdr: Xdr) {
  function js(value: any): unknown {
    if (!value) return null;
    const tag = value.switch();
    switch (tag) {
      case xdr.ScValType.scvSymbol:
        return value.symbol().toString();
      case xdr.ScValType.scvString:
        return value.str().toString();
      case xdr.ScValType.scvBool:
        return value.b();
      case xdr.ScValType.scvU32:
        return Number(value.u32());
      case xdr.ScValType.scvI32:
        return Number(value.i32());
      case xdr.ScValType.scvU64:
        return (value.u64().lo() as bigint).toString();
      case xdr.ScValType.scvI64:
        return (value.i64().lo() as bigint).toString();
      case xdr.ScValType.scvI128:
      case xdr.ScValType.scvU128: {
        const parts = tag === xdr.ScValType.scvI128 ? value.i128() : value.u128();
        const hi = BigInt(parts.hi() as bigint);
        const lo = BigInt(parts.lo() as bigint);
        return (hi * (1n << 64n) + lo).toString();
      }
      case xdr.ScValType.scvBytes:
        return Buffer.from(value.bytes() as Uint8Array).toString('hex');
      case xdr.ScValType.scvVec:
        return (value.vec() as unknown[]).map(js);
      case xdr.ScValType.scvMap:
        return Object.fromEntries(
          (value.map() as Array<{ key(): unknown; val(): unknown }>).map((entry) => [
            js(entry.key()) as string,
            js(entry.val()),
          ]),
        );
      default:
        return null;
    }
  }

  return function decodeEvent(raw: {
    contractId?: string;
    id?: string;
    topics: string[];
    value: { xdr?: string } | string;
    ledger?: number;
    txHash?: string;
  }): JsonEvent {
    const topics = (raw.topics ?? []).map((t) =>
      js(xdr.ScVal.fromXDR(t, 'base64')),
    );
    const encoded = typeof raw.value === 'string' ? raw.value : raw.value?.xdr;
    const value = encoded
      ? js(xdr.ScVal.fromXDR(encoded, 'base64'))
      : null;
    return {
      contract: raw.contractId ?? raw.id ?? '',
      name: String(topics[0] ?? 'unknown'),
      topics,
      value,
      ledger: raw.ledger ?? 0,
      txHash: raw.txHash ?? '',
    };
  };
}
