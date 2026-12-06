-- Equoria-z4v77.2: separate completion receipts from the per-horse roll cursor.
-- Historical roll cursors do not record a completion instant. Leave older receipts NULL
-- rather than inventing one; only observed completions are eligible for a time-back reset.
ALTER TABLE "horses" ADD COLUMN "traitRevealCompletedAt" TIMESTAMP(3);
