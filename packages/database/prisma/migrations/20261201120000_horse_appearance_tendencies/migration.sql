-- Genetics slice 4 (owner rulings q417-q419, q439, q440, 2026-12-01): a
-- nullable column for each horse's four hidden inherited appearance
-- tendencies (bayBlackDistribution, sooty, pangare, flaxen), fixed for life.
-- Schema only: no row is written here and there is no index. New horses get
-- the record in the same write that creates them; existing horses are filled
-- by backend/scripts/backfill-appearance-tendencies.mjs (dry run first). The
-- game does not read it yet and no response ever carries it.

ALTER TABLE "horses" ADD COLUMN "appearanceTendencies" JSONB;
