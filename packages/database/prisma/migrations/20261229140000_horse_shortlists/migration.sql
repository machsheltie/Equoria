-- Equoria-aqxv4.3 (Q-DESK-1251 A): the horses a player has starred in the Sale Catalog.
-- Additive: one new table and no backfill. The server already running never reads it.

BEGIN;

CREATE TABLE "horse_shortlists" (
    "userId" TEXT NOT NULL,
    "horseId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horse_shortlists_pkey" PRIMARY KEY ("userId","horseId")
);

CREATE INDEX "horse_shortlists_userId_createdAt_horseId_idx" ON "horse_shortlists"("userId", "createdAt", "horseId");

CREATE INDEX "horse_shortlists_horseId_idx" ON "horse_shortlists"("horseId");

ALTER TABLE "horse_shortlists" ADD CONSTRAINT "horse_shortlists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "horse_shortlists" ADD CONSTRAINT "horse_shortlists_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
