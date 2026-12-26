-- Equoria-sanaf, for Equoria-t6jpd.2: the team an entry belongs to and the part its horse takes.
-- Two empty columns; the server still running during the deploy neither reads nor writes them.
--
-- The CHECK compares the two IS NULL tests on purpose: a shorter form gives NULL for a team without
-- a part, and Postgres accepts NULL.
--
-- The partial index allows one place per player in a team show; ordinary shows still take several
-- horses of one player. Neither is modeled by Prisma.
--
-- The key is NO ACTION on purpose: a team with a paid place cannot be deleted by itself, and
-- deleting the whole show still removes both. It comes last.

BEGIN;

-- AlterTable
ALTER TABLE "show_entries"
  ADD COLUMN "teamId" INTEGER,
  ADD COLUMN "teamPart" TEXT,
  ADD CONSTRAINT "show_entries_team_check" CHECK (
    ("teamId" IS NULL) = ("teamPart" IS NULL)
    AND (
      "teamPart" IS NULL
      OR "teamPart" IN ('charge', 'ring', 'turn', 'firstLap', 'turningPosts', 'lastLap')
    )
  );

-- CreateIndex
CREATE UNIQUE INDEX "show_entries_teamId_teamPart_key" ON "show_entries"("teamId", "teamPart");

-- CreateIndex
CREATE UNIQUE INDEX "show_entries_team_player_key" ON "show_entries"("showId", "userId")
  WHERE "teamId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "show_entries" ADD CONSTRAINT "show_entries_teamId_showId_fkey" FOREIGN KEY ("teamId", "showId") REFERENCES "show_teams"("id", "showId") ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT;
