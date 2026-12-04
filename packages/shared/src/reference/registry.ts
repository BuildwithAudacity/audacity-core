// Shared invoice registry: one instance across all pools, matching invoice_registry.
// Duplicate detection is global — a second register fails in any pool.

import type { Invoice, LedgerEvent, RegisterInput } from './types.ts';

export class InvoiceRegistry {
  byId: Map<number, Invoice>;
  byPool: Map<string, Map<number, Invoice>>;
  duplicates: Set<string>;
  events: LedgerEvent[];
  private nextId: number;

  constructor() {
    this.byId = new Map<number, Invoice>();
    this.byPool = new Map<string, Map<number, Invoice>>();
    this.duplicates = new Set<string>();
    this.events = [];
    this.nextId = 1;
  }

  register(poolId: string, input: RegisterInput, day = 0): Invoice {
    const key = `${input.shipperId}|${input.invoiceNumber}|${input.sellerRef}`;
    if (this.duplicates.has(key)) throw new Error('duplicate invoice (any pool)');
    const tenor = input.dueDay - input.issueDay;
    if (tenor <= 0 || tenor > 90) throw new Error('tenor outside hard limits');

    const invoice: Invoice = {
      id: this.nextId++,
      poolId,
      originator: input.originator,
      sellerRef: input.sellerRef,
      shipperId: input.shipperId,
      invoiceNumber: input.invoiceNumber,
      faceValueLocal: input.faceValueLocal,
      fxRate: 0n,
      faceValue: 0n,
      issueDay: input.issueDay,
      dueDay: input.dueDay,
      fundDay: null,
      docHash: input.docHash,
      status: 'Registered',
      advance: 0n,
      discountTotal: 0n,
      discountAccrued: 0n,
      repaidPrincipal: 0n,
      repaidIncome: 0n,
      servicingFeePaid: 0n,
      protocolFeePaid: 0n,
      holdbackPaid: 0n,
      writeDown: 0n,
      daysOutstanding: tenor,
    };

    this.duplicates.add(key);
    this.byId.set(invoice.id, invoice);
    let poolInvoices = this.byPool.get(poolId);
    if (!poolInvoices) {
      poolInvoices = new Map<number, Invoice>();
      this.byPool.set(poolId, poolInvoices);
    }
    poolInvoices.set(invoice.id, invoice);
    this.events.push({ day, type: 'invoice_registered', detail: `invoice ${invoice.id} in pool ${poolId} (${input.shipperId})` });
    return invoice;
  }

  invoicesForPool(poolId: string): Map<number, Invoice> {
    let poolInvoices = this.byPool.get(poolId);
    if (!poolInvoices) {
      poolInvoices = new Map<number, Invoice>();
      this.byPool.set(poolId, poolInvoices);
    }
    return poolInvoices;
  }

  get(id: number): Invoice | undefined {
    return this.byId.get(id);
  }

  all(): Invoice[] {
    return Array.from(this.byId.values());
  }

  /** Public track-record stats, matching contracts/invoice_registry::get_stats. */
  stats(originator: string): { funded: number; repaid: number; late: number; defaulted: number; fundedAmount: bigint } {
    const relevant = this.all().filter((v) => v.originator === originator);
    const isFunded = (s: Invoice['status']) =>
      s === 'Funded' || s === 'Repaid' || s === 'Late' || s === 'Defaulted';
    return {
      funded: relevant.filter((v) => isFunded(v.status)).length,
      repaid: relevant.filter((v) => v.status === 'Repaid').length,
      late: relevant.filter((v) => v.status === 'Late').length,
      defaulted: relevant.filter((v) => v.status === 'Defaulted').length,
      fundedAmount: relevant.filter((v) => isFunded(v.status)).reduce((sum, v) => sum + v.advance, 0n),
    };
  }
}
