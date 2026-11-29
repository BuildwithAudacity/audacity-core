-- Earlier projection compared the raw lowercase event name with the camelCase
-- handler name, so deposit requests were stored as withdrawals. Repair them
-- from the event ledger, which is the source of truth.
UPDATE requests r
SET kind = 'deposit'
FROM events e
WHERE e.name = 'deposit_requested'
  AND r.id::text = e.ledger::text
  AND r.kind <> 'deposit';
