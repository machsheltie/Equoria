-- Equoria-sanaf, for Equoria-t6jpd.2: a club's teams of three in a team show (Q-DESK-1018 to 1020,
-- 1070 to 1073). One new, empty table; nothing uses it yet.
--
-- Its key to "Club" is in the next file on purpose: play writes the two tables in both orders
-- (creating a club show writes Club, then shows; returning its prize writes shows, then Club), so
-- one transaction that locked both could deadlock with it.

BEGIN;

-- CreateTable
CREATE TABLE "show_teams" (
    "id" SERIAL NOT NULL,
    "showId" INTEGER NOT NULL,
    "clubId" INTEGER,
    "clubName" TEXT NOT NULL,
    "teamNumber" INTEGER NOT NULL,
    "filledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "show_teams_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "show_teams_teamNumber_check" CHECK ("teamNumber" >= 1)
);

-- CreateIndex
CREATE INDEX "show_teams_clubId_idx" ON "show_teams"("clubId");

-- CreateIndex
CREATE UNIQUE INDEX "show_teams_showId_clubId_teamNumber_key" ON "show_teams"("showId", "clubId", "teamNumber");

-- CreateIndex
CREATE UNIQUE INDEX "show_teams_id_showId_key" ON "show_teams"("id", "showId");

-- AddForeignKey
ALTER TABLE "show_teams" ADD CONSTRAINT "show_teams_showId_fkey" FOREIGN KEY ("showId") REFERENCES "shows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
