-- Equoria-0p4lt, for Equoria-hmm14.1: the crafting material of a month's theme, null until chosen.
--
-- On its own on purpose: a show entry writes "shows" and then reads the theme, so a file that
-- alters "SeasonalTheme" and also locks "shows" could deadlock with it.

BEGIN;

-- AlterTable
ALTER TABLE "SeasonalTheme"
  ADD COLUMN "craftingMaterial" TEXT,
  ADD CONSTRAINT "SeasonalTheme_craftingMaterial_check" CHECK (
    "craftingMaterial" IS NULL
    OR "craftingMaterial" IN (
        'starlightSilver', 'roseRibbon', 'emeraldBraid', 'pearlThread',
        'garlandBrocade', 'goldenBraid', 'sapphireSilk', 'copperStuds',
        'tapestryCloth', 'nightshadeVelvet', 'amberBeads', 'snowflakeLace'
    )
  );

COMMIT;
