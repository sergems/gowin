-- Responsible gambling / compliance fields on users.
-- Idempotent.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS deposit_limit_daily numeric(15,2),
  ADD COLUMN IF NOT EXISTS deposit_limit_weekly numeric(15,2),
  ADD COLUMN IF NOT EXISTS deposit_limit_monthly numeric(15,2),
  ADD COLUMN IF NOT EXISTS loss_limit_daily numeric(15,2),
  ADD COLUMN IF NOT EXISTS loss_limit_weekly numeric(15,2),
  ADD COLUMN IF NOT EXISTS loss_limit_monthly numeric(15,2),
  ADD COLUMN IF NOT EXISTS stake_limit_daily numeric(15,2),
  ADD COLUMN IF NOT EXISTS stake_limit_weekly numeric(15,2),
  ADD COLUMN IF NOT EXISTS stake_limit_monthly numeric(15,2),
  ADD COLUMN IF NOT EXISTS self_excluded_until timestamptz,
  ADD COLUMN IF NOT EXISTS cool_off_until timestamptz,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS age_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rg_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_users_self_excluded_until ON users (self_excluded_until) WHERE self_excluded_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_cool_off_until ON users (cool_off_until) WHERE cool_off_until IS NOT NULL;
