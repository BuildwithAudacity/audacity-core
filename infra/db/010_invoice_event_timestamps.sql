-- Timestamps (as ledger numbers) for invoice funding and repayment, so the
-- track record can filter by real 30/90-day windows instead of guessing.
ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS funded_at BIGINT,
    ADD COLUMN IF NOT EXISTS repaid_at BIGINT;
