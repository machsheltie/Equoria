-- Equoria-cs5sh.3 (shared rider pool, owner ruling Q-DESK-873, 2026-12-18): when the current
-- or latest player hired this rider. NULL means never hired: a new rider waiting in the
-- pool, which does not age until its first hire.
--
-- Additive: one nullable column, no index (riders_userId_retired_idx serves the pool). The
-- server still running during the deploy ignores it; a rider it hires keeps NULL, still
-- ages because it has a player, and gets the date when that player lets it go.
--
-- Backfill: every existing rider row was created by a hire, so its creation date is its
-- first hire date.

ALTER TABLE "riders" ADD COLUMN "hiredAt" TIMESTAMP(3);

UPDATE "riders" SET "hiredAt" = "createdAt";
