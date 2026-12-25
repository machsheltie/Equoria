-- Equoria-kwdrn (BF-13-FINAL): a feed given earlier on the breeding day counts toward the fully fed week.
--
-- Additive: one empty column. The tier of a past feed was never stored, so no row is filled in, and a
-- mare fed before this runs is counted as she is today. Safe while the old server still answers: it
-- neither reads nor writes the column.
ALTER TABLE "horses" ADD COLUMN "lastFedTier" TEXT;
