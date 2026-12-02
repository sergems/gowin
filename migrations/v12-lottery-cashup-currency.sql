-- v12: Lottery tickets and branch cash-up/float currency support
-- Adds currency/wallet tracking to lottery tickets and branch float/cash-up records.
-- Idempotent where possible.

-- Lottery tickets: currency + wallet
ALTER TABLE lottery_tickets
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS wallet_id integer REFERENCES wallets(id) ON DELETE SET NULL;

UPDATE lottery_tickets lt
SET currency = 'USD'
WHERE lt.currency IS NULL;

UPDATE lottery_tickets lt
SET wallet_id = w.id
FROM wallets w
WHERE lt.user_id = w.user_id AND w.currency = COALESCE(lt.currency, 'USD') AND lt.wallet_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_lottery_tickets_currency ON lottery_tickets(currency);
CREATE INDEX IF NOT EXISTS idx_lottery_tickets_wallet_id ON lottery_tickets(wallet_id);

-- Branch float allocations: currency + wallet
ALTER TABLE branch_float_allocations
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS wallet_id integer REFERENCES wallets(id) ON DELETE SET NULL;

UPDATE branch_float_allocations a
SET currency = 'USD'
WHERE a.currency IS NULL;

UPDATE branch_float_allocations a
SET wallet_id = w.id
FROM wallets w
WHERE a.agent_id = w.user_id AND w.currency = COALESCE(a.currency, 'USD') AND a.wallet_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_branch_float_allocations_currency ON branch_float_allocations(currency);
CREATE INDEX IF NOT EXISTS idx_branch_float_allocations_wallet_id ON branch_float_allocations(wallet_id);

-- Cash-up sessions: currency
ALTER TABLE cash_up_sessions
  ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'USD';

UPDATE cash_up_sessions s
SET currency = a.currency
FROM branch_float_allocations a
WHERE s.allocation_id = a.id AND (s.currency IS NULL OR s.currency = 'USD');

CREATE INDEX IF NOT EXISTS idx_cash_up_sessions_currency ON cash_up_sessions(currency);
