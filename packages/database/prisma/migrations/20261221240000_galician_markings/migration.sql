-- Equoria-dg9cl (Q-DESK-783 A). Lower the Galician horse's broad face white and its per-leg white chance one small step per
-- Dot's color audit. The PURAGA breeding program asks for black or dark-pointed bay with little white, so the blaze falls
-- 0.30 -> 0.25 and the 5 points go to no face white 0.18 -> 0.23 (star 0.16, strip 0.16 and snip 0.20 stay), and the per-leg
-- chance falls 0.60 -> 0.55. Leg type weights, the four-leg cap and every coat color weight are not changed. Data only and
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
    "face": {"none": 0.23, "star": 0.16, "strip": 0.16, "blaze": 0.25, "snip": 0.2},
    "legsGeneralProbability": 0.55
  }'::jsonb
)
WHERE "name" = 'Galician horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
