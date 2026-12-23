-- Equoria-0p4lt, for Equoria-eg6wa: the month of a vote the game opened by itself, null for every
-- vote there is. One per club and month; any number of votes may have none.

BEGIN;

-- AlterTable
ALTER TABLE "ClubElection"
  ADD COLUMN "automaticMonth" TEXT,
  ADD CONSTRAINT "ClubElection_automaticMonth_check"
    CHECK ("automaticMonth" IS NULL OR "automaticMonth" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

-- CreateIndex
CREATE UNIQUE INDEX "ClubElection_clubId_automaticMonth_key" ON "ClubElection"("clubId", "automaticMonth");

COMMIT;
