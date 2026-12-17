-- Equoria-lzvoh (Q-DESK-783 A). Cut the Estonian Draft's white markings one small step for every horse of the breed.
-- Evidence: the home society prefers sparse markings on head, body and legs (qualitative, no numbers); the game gave 91% of
-- horses a white leg.
-- Face: none 0.35 -> 0.40 and blaze 0.13 -> 0.08; star, strip and snip are kept. Legs: the per-leg chance 0.45 -> 0.40.
-- The leg type mix, the cap of four marked legs, colors and every other key stay. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.40, "star": 0.24, "strip": 0.16, "blaze": 0.08, "snip": 0.12},
    "legsGeneralProbability": 0.4
  }'::jsonb
)
WHERE "name" = 'Estonian Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
