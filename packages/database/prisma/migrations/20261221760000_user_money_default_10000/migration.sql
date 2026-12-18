-- Equoria-thjb9 (Vol 15 row 10): new accounts start with 10,000 coins, matching
-- authConstants.mjs starterMoney. Only the column default changes; existing users'
-- balances are untouched.
ALTER TABLE "User" ALTER COLUMN "money" SET DEFAULT 10000;
