-- Idempotent backfill of invoices.funded_at and invoices.repaid_at from the
-- authoritative events log (run after 010_invoice_event_timestamps.sql).
-- Safe to run multiple times; only fills rows where the column is still NULL.

WITH funded_events AS (
    SELECT
        (COALESCE(
            NULLIF(payload_json->'topics'->>1, ''),
            NULLIF(payload_json->'value'->>'id', '')
        ))::BIGINT AS invoice_id,
        MIN(ledger) AS funded_ledger
    FROM events
    WHERE name IN ('InvoiceFunded', 'invoice_funded')
      AND COALESCE(
            NULLIF(payload_json->'topics'->>1, ''),
            NULLIF(payload_json->'value'->>'id', '')
          ) ~ '^[0-9]+$'
    GROUP BY 1
)
UPDATE invoices AS i
SET funded_at = f.funded_ledger
FROM funded_events AS f
WHERE i.id = f.invoice_id
  AND i.funded_at IS NULL;

WITH repayment_events AS (
    SELECT
        (COALESCE(
            NULLIF(payload_json->'topics'->>1, ''),
            NULLIF(payload_json->'value'->>'id', '')
        ))::BIGINT AS invoice_id,
        MIN(ledger) AS repaid_ledger
    FROM events
    WHERE name IN ('RepaymentPosted', 'repayment_posted')
      AND COALESCE(
            NULLIF(payload_json->'topics'->>1, ''),
            NULLIF(payload_json->'value'->>'id', '')
          ) ~ '^[0-9]+$'
    GROUP BY 1
)
UPDATE invoices AS i
SET repaid_at = r.repaid_ledger
FROM repayment_events AS r
WHERE i.id = r.invoice_id
  AND i.repaid_at IS NULL;
