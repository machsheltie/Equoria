-- Equoria-epngi (Q-DESK-783 A). Lower the Jaca Navarra's face and leg white one small step for every horse of the breed.
-- The Navarra breeding programme describes the usual animal as generally unmarked on the face and legs (descriptive, not a
-- zero-percent rule), so both white figures were high.
-- Face: no face white 0.55 -> 0.60, the white types scaled down together: star 0.20 -> 0.18, strip 0.12 -> 0.11,
-- blaze 0.05 -> 0.04, snip 0.08 -> 0.07; face white 45% -> 40%. Legs: the per-leg chance 0.22 -> 0.17. The leg type mix
-- and the cap of four legs are kept.
-- Colors and every other key are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run
-- again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.60, "star": 0.18, "strip": 0.11, "blaze": 0.04, "snip": 0.07},
    "legsGeneralProbability": 0.17
  }'::jsonb
)
WHERE "name" = 'Jaca Navarra'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
