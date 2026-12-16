-- Equoria-5bsz0 (Q-DESK-783 A). Lower the Taishū horse's face and leg white one small step for every horse of the breed.
-- JEAA Appendix 2 (printed p.15) states Bay and Dark Bay predominate and ordinary white is rare, so both white figures were high.
-- Face: no face white 0.55 -> 0.60, given by star 0.22 -> 0.20, strip 0.12 -> 0.11, blaze 0.04 -> 0.03, snip 0.07 -> 0.06
-- (face white 45% -> 40%). Legs: the per-leg chance stays 0.20; five points move within the leg type mix from the tall marks to
-- the small one: sock 0.18 -> 0.15, stocking 0.12 -> 0.10, coronet 0.40 -> 0.45 (pastern 0.30 kept). Colors and every other key
-- are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
-- their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.60, "star": 0.20, "strip": 0.11, "blaze": 0.03, "snip": 0.06},
    "legsGeneralProbability": 0.20,
    "legSpecificProbabilities": {"coronet": 0.45, "pastern": 0.30, "sock": 0.15, "stocking": 0.10}
  }'::jsonb
)
WHERE "name" = 'Taishū horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
