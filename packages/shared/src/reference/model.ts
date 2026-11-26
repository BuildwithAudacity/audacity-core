// Chain-free reference implementation of the pool contract's accounting.
// Purpose: an oracle for the Soroban contracts and a demo surface for validation.
// It is deliberately deterministic and has no chain, wallet or network dependency.

import type {
  EpochSnapshot,
  Invoice,
  LedgerEvent,
  PoolConfig,
  RegisterInput,
  Request,
  Tranche,
} from './types.ts';
import { InvoiceRegistry } from './registry.ts';
import { bpsDown, ceilDiv, localToPool, max, min, SCALE, annualDown } from './money.ts';

export type { RegisterInput } from './types.ts';

interface Derived {
  advancesOutstanding: bigint;
  accruedIncome: bigint;
  poolValue: bigint;
  juniorValue: bigint;
  seniorPrice: bigint;
  juniorPrice: bigint;
  lateCount: number;
}

function priceOf(value: bigint, supply: bigint): bigint {
  return supply === 0n ? SCALE : (value * SCALE) / supply;
}

export class ReferencePool {
  config: PoolConfig;
  day: number;
  paused: boolean;
  cash: bigint;
  escrow: bigint;
  seniorValue: bigint;
  seniorSupply: bigint;
  juniorSupply: bigint;
  whitelist: Set<string>;
  registry: InvoiceRegistry;
  requests: Request[];
  positions: Map<string, bigint>;
  events: LedgerEvent[];
  epoch: number;
  private nextRequestId: number;

  constructor(config: PoolConfig, registry = new InvoiceRegistry(), startDay = 0) {
    this.config = config;
    this.day = startDay;
    this.paused = false;
    this.cash = 0n;
    this.escrow = 0n;
    this.seniorValue = 0n;
    this.seniorSupply = 0n;
    this.juniorSupply = 0n;
    this.whitelist = new Set<string>();
    this.registry = registry;
    this.requests = [];
    this.positions = new Map<string, bigint>();
    this.events = [];
    this.epoch = 0;
    this.nextRequestId = 1;
  }

  /** This pool's view of the shared registry. Invoices are never copied between pools. */
  get invoices(): Map<number, Invoice> {
    return this.registry.invoicesForPool(this.config.id);
  }

  // ---------- derived state ----------

  private performing(invoice: Invoice): boolean {
    return invoice.status === 'Funded' || invoice.status === 'Late';
  }

  private principalOutstanding(invoice: Invoice): bigint {
    return invoice.advance - invoice.repaidPrincipal;
  }

  private incomeOutstanding(invoice: Invoice): bigint {
    return invoice.discountAccrued - invoice.repaidIncome;
  }

  computeDerived(): Derived {
    let advancesOutstanding = 0n;
    let accruedIncome = 0n;
    let lateCount = 0;
    for (const inv of this.invoices.values()) {
      if (this.performing(inv)) {
        advancesOutstanding += this.principalOutstanding(inv);
        accruedIncome += this.incomeOutstanding(inv);
      }
      if (inv.status === 'Late') lateCount += 1;
    }
    const poolValue = this.cash + advancesOutstanding + accruedIncome;
    const juniorValue = poolValue - this.seniorValue;
    return {
      advancesOutstanding,
      accruedIncome,
      poolValue,
      juniorValue,
      seniorPrice: priceOf(this.seniorValue, this.seniorSupply),
      juniorPrice: priceOf(max(juniorValue, 0n), this.juniorSupply),
      lateCount,
    };
  }

  /** Mutation path: cap senior to pool value, as the contract would on a write-down. */
  private sync(): Derived {
    let d = this.computeDerived();
    if (this.seniorValue > d.poolValue) {
      const cut = this.seniorValue - d.poolValue;
      this.seniorValue = d.poolValue;
      this.emit('senior_capped', `senior value cut by ${cut} to stay within pool value`);
      d = this.computeDerived();
    }
    return d;
  }

  private emit(type: string, detail: string): void {
    this.events.push({ day: this.day, type, detail });
  }

  snapshot(): EpochSnapshot {
    const d = this.computeDerived();
    return {
      epoch: this.epoch,
      day: this.day,
      cash: this.cash,
      advancesOutstanding: d.advancesOutstanding,
      accruedIncome: d.accruedIncome,
      poolValue: d.poolValue,
      seniorValue: this.seniorValue,
      juniorValue: d.juniorValue,
      seniorPrice: d.seniorPrice,
      juniorPrice: d.juniorPrice,
      seniorSupply: this.seniorSupply,
      juniorSupply: this.juniorSupply,
    };
  }

  // ---------- roles and config ----------

  addWhitelist(wallets: string[]): void {
    for (const w of wallets) this.whitelist.add(w);
    this.emit('whitelist', `${wallets.length} wallet(s) allowlisted`);
  }

  removeWhitelist(wallets: string[]): void {
    for (const w of wallets) this.whitelist.delete(w);
    this.emit('unwhitelist', `${wallets.length} wallet(s) removed`);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.emit(paused ? 'paused' : 'unpaused', 'funding and deposits halted');
  }

  tick(day: number): void {
    if (day < this.day) throw new Error('time cannot go backwards');
    this.day = day;
    this.accrueIncome();
    this.sync();
  }

  private accrueIncome(): void {
    for (const inv of this.invoices.values()) {
      if (!this.performing(inv) || inv.fundDay === null) continue;
      const tenor = inv.dueDay - inv.issueDay;
      if (tenor <= 0) continue;
      const elapsed = Math.min(Math.max(this.day - inv.fundDay, 0), tenor);
      inv.discountAccrued = (inv.discountTotal * BigInt(elapsed)) / BigInt(tenor);
    }
  }

  // ---------- requests and epochs ----------

  requestDeposit(wallet: string, tranche: Tranche, amount: bigint): number {
    this.assertWhitelisted(wallet);
    if (amount <= 0n) throw new Error('deposit amount must be positive');
    if (amount > this.config.depositCapPerWallet) throw new Error('deposit cap exceeded');
    if (this.paused) throw new Error('deposits halted while paused');
    const id = this.nextRequestId++;
    this.requests.push({ id, day: this.day, type: 'deposit', tranche, wallet, amount, status: 'pending', filled: 0n });
    this.escrow += amount;
    this.emit('deposit_requested', `${tranche} ${amount} from ${wallet}`);
    return id;
  }

  requestWithdraw(wallet: string, tranche: Tranche, shares: bigint): number {
    if (shares <= 0n) throw new Error('withdrawal shares must be positive');
    if (this.availableShares(wallet, tranche) < shares) throw new Error('insufficient unlocked shares');
    const id = this.nextRequestId++;
    this.requests.push({ id, day: this.day, type: 'withdraw', tranche, wallet, amount: shares, status: 'pending', filled: 0n });
    this.emit('withdraw_requested', `${tranche} ${shares} shares from ${wallet}`);
    return id;
  }

  cancelRequest(id: number): void {
    const req = this.requests.find((r) => r.id === id);
    if (!req || req.status !== 'pending') throw new Error('request not cancellable');
    if (req.type === 'deposit') this.escrow -= req.amount;
    req.status = 'cancelled';
    this.emit('request_cancelled', `request ${id}`);
  }

  private availableShares(wallet: string, tranche: Tranche): bigint {
    const owned = this.positions.get(this.positionKey(wallet, tranche)) ?? 0n;
    let locked = 0n;
    for (const r of this.requests) {
      if (r.status === 'pending' && r.type === 'withdraw' && r.wallet === wallet && r.tranche === tranche) {
        locked += r.amount - r.filled;
      }
    }
    return owned - locked;
  }

  private positionKey(wallet: string, tranche: Tranche): string {
    return `${wallet}:${tranche}`;
  }

  closeEpoch(): EpochSnapshot {
    this.accrueIncome();

    // 3. Accrue senior yield, capped at pool value.
    let d = this.computeDerived();
    const yieldAmount = annualDown(this.seniorValue, this.config.seniorTargetRateBps, this.config.cycleDays);
    this.seniorValue = min(this.seniorValue + yieldAmount, d.poolValue);
    this.emit('senior_yield', `accrued ${yieldAmount}`);

    // 4. Price shares, then settle deposits and withdrawals.
    d = this.sync();

    for (const req of this.requests.filter((r) => r.status === 'pending' && r.type === 'deposit')) {
      const price = req.tranche === 'senior' ? d.seniorPrice : d.juniorPrice;
      const shares = (req.amount * SCALE) / price;
      if (shares <= 0n) continue;
      this.positions.set(this.positionKey(req.wallet, req.tranche), (this.positions.get(this.positionKey(req.wallet, req.tranche)) ?? 0n) + shares);
      if (req.tranche === 'senior') {
        this.seniorSupply += shares;
        this.seniorValue += req.amount;
      } else {
        this.juniorSupply += shares;
      }
      this.escrow -= req.amount;
      this.cash += req.amount;
      req.status = shares === req.amount ? 'settled' : 'partial';
      req.filled = shares;
      this.emit('deposit_settled', `${req.tranche} ${req.amount} -> ${shares} shares at ${price}`);
    }

    d = this.sync();

    for (const req of this.requests.filter((r) => r.status === 'pending' && r.type === 'withdraw')) {
      const price = req.tranche === 'senior' ? d.seniorPrice : d.juniorPrice;
      if (price <= 0n) continue;
      let shares = req.amount - req.filled;
      let cashOut = (shares * price) / SCALE;
      if (cashOut > this.cash) {
        shares = (this.cash * SCALE) / price;
        cashOut = (shares * price) / SCALE;
      }
      if (req.tranche === 'junior') {
        const afterPool = d.poolValue - cashOut;
        const afterJunior = afterPool - this.seniorValue;
        if (afterJunior < bpsDown(afterPool, this.config.minJuniorRatioBps)) continue;
      }
      if (shares <= 0n || cashOut <= 0n) continue;
      this.positions.set(this.positionKey(req.wallet, req.tranche), (this.positions.get(this.positionKey(req.wallet, req.tranche)) ?? 0n) - shares);
      if (req.tranche === 'senior') {
        this.seniorSupply -= shares;
        this.seniorValue -= cashOut;
      } else {
        this.juniorSupply -= shares;
      }
      this.cash -= cashOut;
      req.filled += shares;
      req.status = req.filled === req.amount ? 'settled' : 'partial';
      this.emit('withdraw_settled', `${req.tranche} ${shares} shares -> ${cashOut} (partial fills roll over)`);
    }

    this.epoch += 1;
    d = this.sync();
    this.emit('epoch_closed', `epoch ${this.epoch} at pool value ${d.poolValue}`);
    return this.snapshot();
  }

  // ---------- invoices ----------

  registerInvoice(input: RegisterInput): Invoice {
    if (input.originator !== this.config.originator) throw new Error('originator can only touch its own pool');
    const invoice = this.registry.register(this.config.id, input, this.day);
    this.emit('invoice_registered', `invoice ${invoice.id} (${input.shipperId})`);
    return invoice;
  }

  verifyInvoice(id: number, fxRate: bigint, actor: string): void {
    if (actor !== this.config.ops) throw new Error('only ops can verify');
    const inv = this.invoice(id);
    if (inv.status !== 'Registered') throw new Error('invoice is not Registered');
    if (fxRate <= 0n) throw new Error('fxRate must be positive');
    inv.fxRate = fxRate;
    inv.faceValue = localToPool(inv.faceValueLocal, fxRate);
    inv.status = 'Verified';
    this.emit('invoice_verified', `invoice ${id} at ${fxRate} NGN/USDT`);
  }

  rejectInvoice(id: number, actor: string): void {
    if (actor !== this.config.ops) throw new Error('only ops can reject');
    const inv = this.invoice(id);
    inv.status = 'Rejected';
    this.emit('invoice_rejected', `invoice ${id}`);
  }

  fundInvoice(id: number, actor: string): bigint {
    if (actor !== this.config.originator) throw new Error('originator can only touch its own pool');
    if (this.paused) throw new Error('funding halted while paused');
    const inv = this.invoice(id);
    if (inv.status !== 'Verified') throw new Error('invoice must be Verified');
    if (!this.config.approvedShippers.includes(inv.shipperId)) throw new Error('shipper not approved');
    const tenor = inv.dueDay - inv.issueDay;
    if (tenor < this.config.minTenorDays || tenor > this.config.maxTenorDays) throw new Error('tenor outside pool limits');
    const d = this.computeDerived();
    if (d.lateCount >= this.config.lateThresholdCount) throw new Error('late threshold blocks funding');

    const advance = bpsDown(inv.faceValue, this.config.advanceRateBps);
    if (advance > this.cash) throw new Error('insufficient pool cash');
    const shipperOutstanding = this.shipperOutstanding(inv.shipperId);
    if (shipperOutstanding + advance > bpsDown(d.poolValue, this.config.concentrationCapBps)) {
      throw new Error('shipper concentration cap exceeded');
    }
    if (d.poolValue > 0n && d.juniorValue < bpsDown(d.poolValue, this.config.minJuniorRatioBps)) {
      throw new Error('funding blocked: junior below minimum ratio');
    }

    inv.advance = advance;
    inv.discountTotal = annualDown(advance, this.config.discountRateBps, tenor);
    inv.fundDay = this.day;
    inv.status = 'Funded';
    this.cash -= advance;
    this.emit('invoice_funded', `invoice ${id}: advance ${advance} paid out`);
    this.sync();
    return advance;
  }

  private shipperOutstanding(shipperId: string): bigint {
    let total = 0n;
    for (const inv of this.invoices.values()) {
      if (inv.shipperId === shipperId && this.performing(inv)) total += this.principalOutstanding(inv);
    }
    return total;
  }

  postRepayment(id: number, amount: bigint, ref: string, recovery = false): void {
    if (amount <= 0n) throw new Error('repayment amount must be positive');
    const inv = this.invoice(id);
    if (!['Funded', 'Late', 'Defaulted'].includes(inv.status)) throw new Error('invoice cannot take a repayment');
    this.accrueIncome();

    let remaining = amount;
    const principal = min(remaining, this.principalOutstanding(inv));
    inv.repaidPrincipal += principal;
    this.cash += principal;
    remaining -= principal;

    const income = min(remaining, this.incomeOutstanding(inv));
    inv.repaidIncome += income;
    this.cash += income;
    remaining -= income;

    const servicing = min(remaining, bpsDown(inv.faceValue, this.config.servicingFeeBps));
    remaining -= servicing;
    const protocol = min(remaining, bpsDown(inv.faceValue, this.config.protocolFeeBps));
    remaining -= protocol;
    inv.servicingFeePaid += servicing;
    inv.protocolFeePaid += protocol;
    inv.holdbackPaid += remaining;

    if (!recovery && inv.repaidPrincipal === inv.advance && inv.repaidIncome === inv.discountAccrued) {
      inv.status = 'Repaid';
    }
    this.emit(
      recovery ? 'recovery_posted' : 'repayment_posted',
      `invoice ${id}: principal ${principal}, income ${income}, fees ${servicing + protocol}, holdback ${remaining} (${ref})`,
    );
    this.sync();
  }

  postRecovery(id: number, amount: bigint, ref: string): void {
    this.postRepayment(id, amount, ref, true);
  }

  markLate(id: number, actor: string): void {
    const inv = this.invoice(id);
    if (inv.status !== 'Funded') throw new Error('only Funded invoices can go late');
    inv.status = 'Late';
    this.emit('invoice_late', `invoice ${id} at ${this.day - inv.dueDay} days past due by ${actor}`);
  }

  markDefault(id: number, actor: string): void {
    const inv = this.invoice(id);
    if (inv.status !== 'Funded' && inv.status !== 'Late') throw new Error('invoice not eligible for default');
    inv.writeDown = this.principalOutstanding(inv) + this.incomeOutstanding(inv);
    inv.status = 'Defaulted';
    this.emit('invoice_defaulted', `invoice ${id} written down by ${inv.writeDown} by ${actor}`);
    this.sync();
  }

  runKeeper(): void {
    for (const inv of this.invoices.values()) {
      if (!this.performing(inv)) continue;
      const pastDue = this.day - inv.dueDay;
      if (pastDue >= this.config.defaultAfterDays) this.markDefault(inv.id, 'keeper');
      else if (pastDue >= this.config.lateAfterDays && inv.status === 'Funded') this.markLate(inv.id, 'keeper');
    }
    this.emit('ttl_extended', 'open invoice storage TTLs extended');
  }

  private invoice(id: number): Invoice {
    const inv = this.registry.get(id);
    if (!inv) throw new Error(`unknown invoice ${id}`);
    if (inv.poolId !== this.config.id) throw new Error(`invoice ${id} belongs to another pool`);
    return inv;
  }

  private assertWhitelisted(wallet: string): void {
    if (!this.whitelist.has(wallet)) throw new Error('wallet is not whitelisted');
  }

  // ---------- invariant checks ----------

  checkInvariants(): string[] {
    const problems: string[] = [];
    const d = this.computeDerived();
    if (this.cash < 0n) problems.push('cash is negative');
    if (this.escrow < 0n) problems.push('escrow is negative');
    if (this.seniorSupply < 0n || this.juniorSupply < 0n) problems.push('supply is negative');
    if (this.seniorValue < 0n) problems.push('senior value is negative');
    if (d.juniorValue < 0n) problems.push('junior value is negative');
    if (this.seniorValue > d.poolValue) problems.push('senior value exceeds pool value');
    if (this.seniorValue + d.juniorValue !== d.poolValue) problems.push('tranche values do not sum to pool value');
    if (d.poolValue !== this.cash + d.advancesOutstanding + d.accruedIncome) {
      problems.push('pool value != cash + advances + accrued income');
    }
    if (d.seniorPrice < 0n || d.juniorPrice < 0n) problems.push('share price is negative');
    for (const inv of this.invoices.values()) {
      if (inv.repaidPrincipal > inv.advance) problems.push(`invoice ${inv.id} repaid principal > advance`);
      if (inv.repaidIncome > inv.discountAccrued) problems.push(`invoice ${inv.id} repaid income > accrued`);
    }
    if (problems.length) throw new Error(`invariant failure: ${problems.join('; ')}`);
    return problems;
  }
}
