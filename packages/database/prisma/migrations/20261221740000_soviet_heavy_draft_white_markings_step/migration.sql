-- Equoria-h24y4 (Q-DESK-853 A). Raise the Soviet Heavy Draft's white face and leg markings one small step for every
-- horse of the breed. A count of 120 selected breeding horses at three Soviet Heavy Draft studs (Kurskaya 2018) found
-- 84% with white on the head and 78% with white on a leg; the game had 45% and 59%.
-- Face: none 0.55 -> 0.50, the white types scaled up together (star 0.22 -> 0.24, strip 0.12 -> 0.13, blaze 0.04 -> 0.05,
-- snip 0.07 -> 0.08). Legs: the per-leg chance of any marking rises 0.20 -> 0.25; the type mix and the cap of four marked
-- legs stay. Colors and every other key are left as they are. Data only and idempotent: it sets absolute values, so it
-- is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.5, "star": 0.24, "strip": 0.13, "blaze": 0.05, "snip": 0.08},
    "legsGeneralProbability": 0.25
  }'::jsonb
)
WHERE "name" = 'Soviet Heavy Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
