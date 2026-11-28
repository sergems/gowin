-- Performance indexes for Kelpay payment lookups and webhook processing.
-- Idempotent: safe to run more than once.
--
--   psql "$DATABASE_URL" -f migrations/v7-kelpay-indexes.sql

CREATE INDEX IF NOT EXISTS idx_kelpay_deposits_transaction_id
  ON kelpay_deposits (kelpay_transaction_id);

CREATE INDEX IF NOT EXISTS idx_withdrawals_kelpay_payout_transaction
  ON withdrawals (kelpay_payout_id, kelpay_transaction_id);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_event_type_created_at
  ON webhook_logs (event_type, created_at);
