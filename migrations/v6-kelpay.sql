-- Replace PawaPay with Kelpay (KECCEL Payment Gateway).
-- Idempotent: safe to run more than once. Existing payment records are preserved.
--
--   psql "$DATABASE_URL" -f migrations/v6-kelpay.sql

-- 1. Deposits table: rename table and gateway-specific columns.
ALTER TABLE IF EXISTS pawapay_deposits RENAME TO kelpay_deposits;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'kelpay_deposits' AND column_name = 'pawapay_status') THEN
    ALTER TABLE kelpay_deposits RENAME COLUMN pawapay_status TO kelpay_status;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'kelpay_deposits' AND column_name = 'pawapay_response') THEN
    ALTER TABLE kelpay_deposits RENAME COLUMN pawapay_response TO kelpay_response;
  END IF;
END $$;

ALTER TABLE IF EXISTS kelpay_deposits ADD COLUMN IF NOT EXISTS kelpay_transaction_id text;
ALTER TABLE IF EXISTS kelpay_deposits ADD COLUMN IF NOT EXISTS status_check_count integer NOT NULL DEFAULT 0;

-- 2. Withdrawals: rename gateway-specific columns, add Kelpay tracking columns.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'withdrawals' AND column_name = 'pawapay_payout_id') THEN
    ALTER TABLE withdrawals RENAME COLUMN pawapay_payout_id TO kelpay_payout_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'withdrawals' AND column_name = 'pawapay_status') THEN
    ALTER TABLE withdrawals RENAME COLUMN pawapay_status TO kelpay_status;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'withdrawals' AND column_name = 'pawapay_response') THEN
    ALTER TABLE withdrawals RENAME COLUMN pawapay_response TO kelpay_response;
  END IF;
END $$;

ALTER TABLE IF EXISTS withdrawals ADD COLUMN IF NOT EXISTS kelpay_transaction_id text;
ALTER TABLE IF EXISTS withdrawals ADD COLUMN IF NOT EXISTS status_check_count integer NOT NULL DEFAULT 0;

-- 3. Drop all PawaPay settings; seed Kelpay defaults (credentials are entered in Admin → Settings).
DELETE FROM settings WHERE key LIKE 'pawapay_%';

INSERT INTO settings (key, value, updated_at) VALUES
  ('kelpay_enabled', 'true', now()),
  ('kelpay_deposits_enabled', 'true', now()),
  ('kelpay_withdrawals_enabled', 'true', now()),
  ('kelpay_min_deposit', '1', now()),
  ('kelpay_max_deposit', '10000', now()),
  ('kelpay_min_withdrawal', '1', now()),
  ('kelpay_max_withdrawal', '10000', now())
ON CONFLICT (key) DO NOTHING;
