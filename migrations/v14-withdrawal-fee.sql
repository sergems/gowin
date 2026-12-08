-- v14: withdrawal admin fee
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS fee_amount numeric(15,2) NOT NULL DEFAULT '0';
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS net_amount numeric(15,2);
UPDATE withdrawals SET net_amount = amount WHERE net_amount IS NULL;
