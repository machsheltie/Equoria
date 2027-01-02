-- Equoria-bh5ex (Q-DESK-1158 A): when the horse's owner was told of a Prestige rank, so the nightly
-- job sends one bell notice for the new ones and never a second.
--
-- Additive: one nullable column. Every rank already held is marked here as told: those are not
-- new, and without the mark the first morning would send a notice for every ranked horse in the
-- game. The server still running during the deploy does not name the column, so a rank it gives
-- after this has no mark and is told the next morning.

ALTER TABLE "horse_prestige_ranks" ADD COLUMN "ownerToldAt" TIMESTAMP(3);

UPDATE "horse_prestige_ranks" SET "ownerToldAt" = CURRENT_TIMESTAMP;
