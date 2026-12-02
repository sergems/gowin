-- v13: Dual-currency branch balances
ALTER TABLE branches ADD COLUMN IF NOT EXISTS balance_cdf numeric(15,2) NOT NULL DEFAULT '0';
UPDATE branches SET balance_cdf = '0' WHERE balance_cdf IS NULL;
