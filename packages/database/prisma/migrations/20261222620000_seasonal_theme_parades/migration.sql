-- Equoria-ni6lx (owner rulings Q-DESK-968 B, Q-DESK-524): a month's theme carries the set of
-- event Parades the game opens for it on the 1st of the month: one discipline per Parade (so
-- the list's length is how many), and the one entry fee they all charge. "paradesOpenedAt" is
-- when the game opened the set; it is written in the same transaction as the Parades, so a
-- theme's set opens once.
--
-- Additive: three columns, no change to an existing row's meaning. A theme made before this
-- has no Parades set, so it opens none until the Head Admin sets some.
-- The CHECK below is not modeled by Prisma: a set never lacks its fee, because the game has
-- no default for it.

ALTER TABLE "SeasonalTheme"
  ADD COLUMN "paradeDisciplines" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "paradeEntryFee" INTEGER,
  ADD COLUMN "paradesOpenedAt" TIMESTAMP(3);

ALTER TABLE "SeasonalTheme"
  ADD CONSTRAINT "SeasonalTheme_paradeEntryFee_check"
  CHECK (
    (cardinality("paradeDisciplines") = 0 OR "paradeEntryFee" IS NOT NULL)
    AND ("paradeEntryFee" IS NULL OR "paradeEntryFee" >= 0)
  );
