-- Equoria-0p4lt, for Equoria-p5mcw.1 and Equoria-xx1rz: a horse's part-point from trainer stars
-- (0 for every horse) and who bred it (null, not known, for every horse; Equoria-xx1rz fills it).
--
-- The breeder's key to "User" is the next file on purpose: a sale reads the horse and then writes
-- "User", and adding a column blocks that read.

BEGIN;

-- AlterTable
ALTER TABLE "horses"
  ADD COLUMN "trainerStarCarry" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "breederId" TEXT,
  ADD CONSTRAINT "horses_trainerStarCarry_check" CHECK ("trainerStarCarry" >= 0 AND "trainerStarCarry" < 48);

-- CreateIndex
CREATE INDEX "horses_breederId_idx" ON "horses"("breederId");

COMMIT;
