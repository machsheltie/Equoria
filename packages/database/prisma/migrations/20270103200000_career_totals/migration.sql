-- Equoria-yaagy.7: career totals of players and horses, filled by the careerTotalsFold job from the show results. New and
-- empty tables; no existing table or row is changed, and nothing reads them yet.
-- "careerTotalsMark" has one row: the last result the totals hold. 0 means none, so the first fold counts from the beginning.

-- CreateTable
CREATE TABLE "playerCareerTotals" (
    "playerId" TEXT NOT NULL,
    "wins" INTEGER NOT NULL,
    "shows" INTEGER NOT NULL,

    CONSTRAINT "playerCareerTotals_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "horseEntrantPrizes" (
    "horseId" INTEGER NOT NULL,
    "entrantUserId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "sinceTracked" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "horseEntrantPrizes_pkey" PRIMARY KEY ("horseId","entrantUserId")
);

-- CreateTable
CREATE TABLE "horseCareerTotals" (
    "horseId" INTEGER NOT NULL,
    "wins" INTEGER NOT NULL,
    "shows" INTEGER NOT NULL,

    CONSTRAINT "horseCareerTotals_pkey" PRIMARY KEY ("horseId")
);

-- CreateTable
CREATE TABLE "careerTotalsMark" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "lastResultId" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "careerTotalsMark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "horseEntrantPrizes_entrantUserId_idx" ON "horseEntrantPrizes"("entrantUserId");

-- CreateIndex
CREATE INDEX "horseCareerTotals_shows_idx" ON "horseCareerTotals"("shows");

-- AddForeignKey
ALTER TABLE "playerCareerTotals" ADD CONSTRAINT "playerCareerTotals_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horseEntrantPrizes" ADD CONSTRAINT "horseEntrantPrizes_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horseEntrantPrizes" ADD CONSTRAINT "horseEntrantPrizes_entrantUserId_fkey" FOREIGN KEY ("entrantUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horseCareerTotals" ADD CONSTRAINT "horseCareerTotals_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "careerTotalsMark" ("id", "lastResultId") VALUES (1, 0);
