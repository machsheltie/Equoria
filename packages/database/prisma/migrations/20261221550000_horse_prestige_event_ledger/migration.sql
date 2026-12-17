-- Equoria-jyf8c: the Prestige Event Ledger (bible vol 13 V6; owner rulings Q-3F-3, Q-3F-3-FINAL).
-- Additive: a new empty table. No backfill: results settled before this migration earn no Prestige.

-- CreateTable
CREATE TABLE "horse_prestige_events" (
    "id" SERIAL NOT NULL,
    "horseId" INTEGER NOT NULL,
    "showId" INTEGER NOT NULL,
    "discipline" TEXT NOT NULL,
    "showType" TEXT NOT NULL,
    "eventClass" TEXT NOT NULL,
    "eventLevel" INTEGER NOT NULL,
    "fieldSize" INTEGER NOT NULL,
    "distinctOwnerCount" INTEGER NOT NULL,
    "placement" INTEGER NOT NULL,
    "prestigeValid" BOOLEAN NOT NULL,
    "placementBase" INTEGER NOT NULL,
    "fieldWeight" DECIMAL(4,2),
    "levelWeight" DECIMAL(4,2) NOT NULL,
    "eventClassWeight" DECIMAL(4,2) NOT NULL,
    "basePrestige" INTEGER NOT NULL,
    "repeatWinBonus" INTEGER NOT NULL,
    "streakBefore" INTEGER NOT NULL,
    "streakAfter" INTEGER NOT NULL,
    "prestigeAwarded" INTEGER NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horse_prestige_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "horse_prestige_events_horseId_settledAt_id_idx" ON "horse_prestige_events"("horseId", "settledAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "horse_prestige_events_showId_horseId_key" ON "horse_prestige_events"("showId", "horseId");

-- AddForeignKey
ALTER TABLE "horse_prestige_events" ADD CONSTRAINT "horse_prestige_events_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_prestige_events" ADD CONSTRAINT "horse_prestige_events_showId_fkey" FOREIGN KEY ("showId") REFERENCES "shows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

