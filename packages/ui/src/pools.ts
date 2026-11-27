export interface PoolOption {
  address: string;
  label: string;
  asset: string;      // full asset contract address
  assetLabel?: string; // readable asset name
  deprecated?: boolean; // old contract kept only for historical data
}

export interface PoolApiConfig {
  pools?: string[]; // addresses of the currently deployed/active pools
  assetLabels?: Record<string, string>;
}

/**
 * Build labelled pool options from the API's /pools and /config responses.
 * Active pools come first. Pools no longer listed in /config are marked as
 * deprecated so nobody signs a transaction against a stale contract.
 */
export function buildPoolOptions(
  rows: { address: string; asset: string; config_json?: { id?: string } }[],
  config: PoolApiConfig,
): PoolOption[] {
  const active = config.pools ?? [];
  return rows
    .map((p) => ({
      address: p.address,
      label: p.config_json?.id ?? p.address.slice(0, 8),
      asset: p.asset,
      assetLabel: config.assetLabels?.[p.asset] ?? 'Asset',
      deprecated: active.length > 0 && !active.includes(p.address),
    }))
    .sort((a, b) => Number(Boolean(a.deprecated)) - Number(Boolean(b.deprecated)));
}
