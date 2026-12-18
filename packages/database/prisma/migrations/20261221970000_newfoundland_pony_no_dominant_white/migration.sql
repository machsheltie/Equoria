-- Equoria-ntarr: Newfoundland pony, owner ruling Q-DESK-720 B (2026-12-14): remove the unsupported dominant-white
-- founder roll (W4/w 0.01) and redistribute the 1 percent proportionally. Data only; no schema change.
-- Seed: backend/data/breeds/Newfoundland pony.txt.
--
-- The gray, roan, dun, E and A weights were already conditional shares of the 99 non-white points, so they stay
-- unchanged and apply to every founder. Only W_DominantWhite (allowed list and weights) and the W4/W4
-- disallowed combination are rewritten (jsonb_set). Name-scoped and rerunnable: a second run sets the same
-- values. No horses row is touched, so existing horses are preserved.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{allowedAlleles,W_DominantWhite}',
      '["w/w"]'::jsonb
    ),
    '{alleleWeights,W_DominantWhite}',
    '{"w/w":1.0}'::jsonb
  ),
  '{disallowedCombinations}',
  '{}'::jsonb
)
WHERE "name" = 'Newfoundland pony'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
