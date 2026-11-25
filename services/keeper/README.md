# keeper

Scheduled worker (daily, plus on-demand ops trigger): marks invoices late at 30 days and default at 90, extends Soroban TTLs for open invoices, and alerts ops on failures. Holds only keeper-role keys, never admin. Planned in P2.4.
