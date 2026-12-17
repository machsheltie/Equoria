-- Equoria-maaln (Q-DESK-783 A). Cut the Tokara horse's white face and leg markings one small step for every horse of
-- the breed. The Japanese published description of the examined type is unmarked (no white on head or legs).
-- Face: star 0.22 -> 0.20, strip 0.12 -> 0.11, blaze 0.04 -> 0.03, snip 0.07 -> 0.06 (5 points together), given to
-- none 0.55 -> 0.60. Legs: the per-leg chance of any marking falls 0.20 -> 0.15; the type mix and the cap of four
-- marked legs stay. Colors and every other key are left as they are. Data only and idempotent: it sets absolute
-- values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.11, "blaze": 0.03, "snip": 0.06},
    "legsGeneralProbability": 0.15
  }'::jsonb
)
WHERE "name" = 'Tokara horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
