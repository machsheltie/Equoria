-- Equoria-hdqho (Q-DESK-783 A). Lower the Garrano's white markings one 5-point step per Dot's color audit. The Portuguese
-- DGAV guide says generally little or no white, so the broad face marks fall: strip 0.12 -> 0.10 and blaze 0.08 -> 0.05,
-- the 5 points going to no face white 0.50 -> 0.55 (star 0.22 and snip 0.08 stay); the per-leg chance falls
-- 0.25 -> 0.20. The leg type weights, the four-leg cap and every coat color weight are not changed. Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.55, "star": 0.22, "strip": 0.10, "blaze": 0.05, "snip": 0.08},
    "legsGeneralProbability": 0.20
  }'::jsonb
)
WHERE "name" = 'Garrano'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
