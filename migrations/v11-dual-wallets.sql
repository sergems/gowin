-- v11: Dual wallet support (USD/CDF)
-- Add currency/wallet separation for bets and transactions; ensure every user has USD and CDF wallets.
-- Idempotent where possible.

ALTER TABLE wallets
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD';

-- Ensure one wallet per user+currency
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'wallets_user_currency_unique'
  ) THEN
    -- If duplicate user+currency rows exist, keep the lowest id.
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id, currency ORDER BY id) rn
      FROM wallets
    )
    DELETE FROM wallets w USING ranked r WHERE w.id = r.id AND r.rn > 1;
    CREATE UNIQUE INDEX wallets_user_currency_unique ON wallets(user_id, currency);
  END IF;
END $$;

-- Backfill missing USD/CDF wallets for existing users
INSERT INTO wallets (user_id, balance, currency, bonus_balance, bonus_rollover_remaining)
SELECT u.id, '0.00', 'USD', '0.00', '0.00'
FROM users u
WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.user_id = u.id AND w.currency = 'USD');

INSERT INTO wallets (user_id, balance, currency, bonus_balance, bonus_rollover_remaining)
SELECT u.id, '0.00', 'CDF', '0.00', '0.00'
FROM users u
WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.user_id = u.id AND w.currency = 'CDF');

-- Transactions: add currency
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD';

UPDATE transactions t
SET currency = w.currency
FROM wallets w
WHERE t.wallet_id = w.id AND (t.currency IS NULL OR t.currency = 'USD' AND w.currency <> 'USD');

-- Bets: add wallet_id and currency
ALTER TABLE bets
  ADD COLUMN IF NOT EXISTS wallet_id integer REFERENCES wallets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD';

UPDATE bets b
SET currency = 'USD'
WHERE b.currency IS NULL;

UPDATE bets b
SET wallet_id = w.id
FROM wallets w
WHERE b.user_id = w.user_id AND w.currency = COALESCE(b.currency, 'USD') AND b.wallet_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_bets_wallet_id ON bets(wallet_id);
CREATE INDEX IF NOT EXISTS idx_bets_currency ON bets(currency);
CREATE INDEX IF NOT EXISTS idx_transactions_currency ON transactions(currency);

-- Vouchers: add currency
ALTER TABLE vouchers
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD';

UPDATE vouchers SET currency = 'USD' WHERE currency IS NULL;
