-- Equoria-xi3v8 (Q-DESK-783 A). Lower the Barraquand horse's snip and leg white one small step each per Dot's color audit. The
-- studbook's initial-entry text allows no white leg marks and head white only above the eye line, so the snip falls 0.06 -> 0.01
-- and the 5 points go to no face white 0.75 -> 0.80 (star 0.12, strip 0.06 and blaze 0.01 stay), and in the leg type mix 5
-- points move from stocking to coronet (0.12 -> 0.07, 0.40 -> 0.45). The per-leg chance (0.02), the four-leg cap and every coat
-- color weight are not changed. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.8, "star": 0.12, "strip": 0.06, "blaze": 0.01, "snip": 0.01},
    "legsGeneralProbability": 0.02,
    "legSpecificProbabilities": {"coronet": 0.45, "pastern": 0.3, "sock": 0.18, "stocking": 0.07}
  }'::jsonb
)
WHERE "name" = 'Barraquand horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
