-- Equoria-e31ko.2: stable crest storage. Additive only: one nullable column, no default, no
-- index, no backfill (a player with no crest simply has null).

-- AlterTable
ALTER TABLE "User" ADD COLUMN "stableCrest" JSONB;
