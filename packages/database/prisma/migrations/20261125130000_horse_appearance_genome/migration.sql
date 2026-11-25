-- Genetics slice 2 (Equoria-8xxnf, owner ruling q396, 2026-11-20): a nullable
-- column for the phased appearance genome converted from "colorGenotype".
-- Schema only: no row is written here. New and changed horses get the record
-- in the same write as their genotype; existing horses are filled by
-- backend/scripts/backfill-appearance-genome.mjs (dry run first). The game
-- does not read it yet and players never receive it.

ALTER TABLE "horses" ADD COLUMN "appearanceGenome" JSONB;
