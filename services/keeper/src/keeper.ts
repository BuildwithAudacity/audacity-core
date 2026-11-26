// Scheduled worker: detects late/default invoices and TTL top-ups.
// It never signs transactions — it asks the API for unsigned XDR.

export interface InvoiceRow {
  id: string;
  pool: string;
  status: string;
  due_date: string;
  advance: string;
}

export interface KeeperAction {
  invoiceId: string;
  pool: string;
  method: 'mark_late' | 'mark_default';
  reason: string;
}

export function findActions(
  invoices: InvoiceRow[],
  params: { lateAfterDays: number; defaultAfterDays: number },
  nowSeconds: number,
): KeeperAction[] {
  const actions: KeeperAction[] = [];
  for (const inv of invoices) {
    if (inv.status !== 'Funded' && inv.status !== 'Late') continue;
    const pastDueDays = Math.floor((nowSeconds - Number(inv.due_date)) / 86_400);
    if (pastDueDays >= params.defaultAfterDays) {
      actions.push({ invoiceId: inv.id, pool: inv.pool, method: 'mark_default', reason: `${pastDueDays} days past due` });
    } else if (pastDueDays >= params.lateAfterDays && inv.status === 'Funded') {
      actions.push({ invoiceId: inv.id, pool: inv.pool, method: 'mark_late', reason: `${pastDueDays} days past due` });
    }
  }
  return actions;
}

export interface AlertSink {
  alert(message: string): void;
}
