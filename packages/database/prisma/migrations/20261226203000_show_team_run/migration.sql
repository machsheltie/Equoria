-- Equoria-sanaf, for Equoria-t6jpd.2: a team show's saved draw, matches, laps and tie rolls, so a
-- rerun repeats the same result. One empty column.

BEGIN;

-- AlterTable
ALTER TABLE "shows" ADD COLUMN "teamRun" JSONB;

COMMIT;
