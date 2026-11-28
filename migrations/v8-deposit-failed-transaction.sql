-- Add deposit_failed transaction type so failed deposits appear in transaction history.
-- Idempotent: ADD VALUE IF NOT EXISTS (Postgres 9.3+; cannot run inside a transaction block).
--
--   psql "$DATABASE_URL" -f migrations/v8-deposit-failed-transaction.sql

ALTER TYPE public.transaction_type ADD VALUE IF NOT EXISTS 'deposit_failed';

-- Backfill: record previously failed deposits that have no transaction row yet.
INSERT INTO transactions (wallet_id, amount, type, description, created_at)
SELECT d.wallet_id, d.amount, 'deposit_failed',
       'Failed mobile money deposit (' || d.currency || ') — ' || COALESCE(d.phone_number, '') || ' [deposit:' || d.deposit_id || ']',
       COALESCE(d.updated_at, d.created_at)
FROM kelpay_deposits d
WHERE d.status = 'FAILED' AND d.wallet_credited = false
  AND NOT EXISTS (
    SELECT 1 FROM transactions t
    WHERE t.wallet_id = d.wallet_id AND t.description LIKE '%[deposit:' || d.deposit_id || ']'
  );
