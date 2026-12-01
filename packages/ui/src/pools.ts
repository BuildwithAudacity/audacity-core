export interface PoolOption {
  address: string;
  label: string;
  asset: string;      // full asset contract address
  assetLabel?: string; // readable asset name
  deprecated?: boolean; // old contract kept only for historical data
}

export interface PoolApiConfig {
  pools?: string[]; // addresses of the currently deployed/active pools
  originatorPools?: string[]; // active pools assigned to the connected originator
  defaultPool?: string; // pool the apps open by default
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
  allowed?: string[],
): PoolOption[] {
  // For an originator, "available" means assigned to that originator, not just
  // globally active. Admin and investor views pass no override.
  const active = allowed ?? config.pools ?? [];
  return rows
    .map((p) => ({
      address: p.address,
      label: p.config_json?.id ?? p.address.slice(0, 8),
      asset: p.asset,
      assetLabel: config.assetLabels?.[p.asset] ?? 'Asset',
      deprecated: active.length > 0 && !active.includes(p.address),
    }))
    .sort((a, b) => {
      const deprecated = Number(Boolean(a.deprecated)) - Number(Boolean(b.deprecated));
      if (deprecated !== 0) return deprecated;
      // /config.defaultPool wins among active pools, so the app opens on the
      // pool the operator actually designated rather than API row order.
      const aDefault = config.defaultPool === a.address ? -1 : 0;
      const bDefault = config.defaultPool === b.address ? -1 : 0;
      return aDefault - bDefault;
    });
}
