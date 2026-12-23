-- Equoria-0p4lt, for Equoria-jyf8c.8: a one-time Prestige award always says which title or record
-- it is for. Nothing writes the table yet. Not modeled by Prisma.

BEGIN;

-- AlterTable
ALTER TABLE "horse_prestige_awards" ADD CONSTRAINT "horse_prestige_awards_awardKey_check"
  CHECK ("awardKey" ~ '[^[:space:]]');

COMMIT;
