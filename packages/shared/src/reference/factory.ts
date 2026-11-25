// Factory-like pool creator: supported assets, wasm-hash analogue (config), pool list.
// Mirrors pool_factory in the PRD; it is not a production contract.

import type { LedgerEvent, PoolConfig } from './types.ts';
import { InvoiceRegistry } from './registry.ts';
import { ReferencePool } from './model.ts';

export class ReferenceFactory {
  admin: string;
  supportedAssets: Set<string>;
  pools: Map<string, ReferencePool>;
  registry: InvoiceRegistry;
  events: LedgerEvent[];

  constructor(admin: string, assets: string[] = []) {
    this.admin = admin;
    this.supportedAssets = new Set(assets);
    this.pools = new Map<string, ReferencePool>();
    this.registry = new InvoiceRegistry();
    this.events = [];
  }

  private assertAdmin(actor: string): void {
    if (actor !== this.admin) throw new Error('only admin multisig can manage pools');
  }

  addAsset(asset: string, actor: string): void {
    this.assertAdmin(actor);
    this.supportedAssets.add(asset);
    this.events.push({ day: 0, type: 'asset_added', detail: asset });
  }

  removeAsset(asset: string, actor: string): void {
    this.assertAdmin(actor);
    this.supportedAssets.delete(asset);
    this.events.push({ day: 0, type: 'asset_removed', detail: `${asset} (new pools only)` });
  }

  createPool(config: PoolConfig, actor: string): ReferencePool {
    this.assertAdmin(actor);
    if (!this.supportedAssets.has(config.asset)) throw new Error('pool asset is not supported');
    if (this.pools.has(config.id)) throw new Error('pool id already exists');
    if (config.admin !== this.admin) throw new Error('pool admin must be the factory admin');
    const pool = new ReferencePool(config, this.registry);
    this.pools.set(config.id, pool);
    this.events.push({ day: 0, type: 'pool_created', detail: `${config.id} (${config.asset}, ${config.originator})` });
    return pool;
  }

  getPool(id: string): ReferencePool | undefined {
    return this.pools.get(id);
  }

  listPools(): ReferencePool[] {
    return Array.from(this.pools.values());
  }
}
