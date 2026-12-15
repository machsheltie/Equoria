-- Equoria-yu25a: club treasury (owner rulings Q-DESK-800, 802, 803, 811, 812).
--
-- Every club starts with 100,000 coins. The column default gives each club that
-- exists when this migration runs its 100,000 once (Prisma applies a migration
-- exactly once), and every club created later starts with it too.
ALTER TABLE "Club" ADD COLUMN     "treasuryBalance" INTEGER NOT NULL DEFAULT 100000,
ADD COLUMN     "treasuryPaidWeekStart" TIMESTAMP(3);

-- Which club show a club-created show is: regular, showcase or championship.
ALTER TABLE "shows" ADD COLUMN     "clubShowKind" TEXT;

-- A club's shows this game week, and its running special shows.
CREATE INDEX "shows_createdByClubId_createdAt_idx" ON "shows"("createdByClubId", "createdAt");

-- The weekly pay (10,000 coins) comes at the start of each game week, Monday
-- 00:00 Eastern. A club that exists at launch gets its first weekly pay at the
-- next week's start, not at once on top of its starting 100,000: mark the
-- current game week as paid. Timestamps are stored as UTC wall time.
UPDATE "Club"
SET "treasuryPaidWeekStart" =
  (date_trunc('week', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York')
  AT TIME ZONE 'UTC';

-- A club's coins never go below zero: a prize the balance cannot cover is
-- refused (P-25o), and this backs that refusal in the database.
ALTER TABLE "Club" ADD CONSTRAINT "Club_treasuryBalance_nonnegative" CHECK ("treasuryBalance" >= 0);

-- Only the three club show kinds, and only on a club-created show.
ALTER TABLE "shows" ADD CONSTRAINT "shows_clubShowKind_valid" CHECK (
  "clubShowKind" IS NULL
  OR ("createdByClubId" IS NOT NULL AND "clubShowKind" IN ('regular', 'showcase', 'championship'))
);
