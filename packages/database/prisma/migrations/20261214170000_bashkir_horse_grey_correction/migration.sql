-- Equoria-ewu0q: correct the Bashkir horse per Dot's color audit (2026-12-11). Data only; no schema change.
--
-- Adds progressive Grey (G/g 0.05, g/g 0.95; a documented default, game estimate, never shown to
-- players) to backend/data/breeds/Bashkir horse.txt. Every other weight is unchanged.
--
-- Narrow on purpose: only the two G_Gray keys are written (jsonb_set), so the seal-brown result of
-- 20261214100000 (A_Agouti At pairs, Seal Brown shades, bayBlackDistribution) is never touched.
-- Name-scoped and rerunnable: a second run sets the same values. No horses row is touched.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,G_Gray}',
    '["g/g","G/g"]'::jsonb
  ),
  '{alleleWeights,G_Gray}',
  '{"g/g":0.95,"G/g":0.05}'::jsonb
)
WHERE "name" = 'Bashkir horse';

COMMIT;
