-- Documents are uploaded before the onchain invoice exists, so invoice_id is optional.
ALTER TABLE documents ALTER COLUMN invoice_id DROP NOT NULL;
