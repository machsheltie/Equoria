-- Equoria-zmhn5 (Q-DESK-783 A). Lower the Marismeño's face and leg white one small step for every horse of the breed.
-- The official breeding programme (MAPA, section 2.2) disqualifies broad face white (caretos) and large stockings.
-- Face: blaze 0.08 -> 0.05, strip 0.14 -> 0.12, given to none 0.45 -> 0.50 (star 0.24 and snip 0.09 kept); face white 55% -> 50%.
-- Legs: the per-leg chance stays 0.28; five points move within the leg type mix from the tall mark to the small one:
-- stocking 0.14 -> 0.09, coronet 0.34 -> 0.39 (pastern 0.30 and sock 0.22 kept). Colors and every other key are left as they
-- are. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.50, "star": 0.24, "strip": 0.12, "blaze": 0.05, "snip": 0.09},
    "legsGeneralProbability": 0.28,
    "legSpecificProbabilities": {"coronet": 0.39, "pastern": 0.30, "sock": 0.22, "stocking": 0.09}
  }'::jsonb
)
WHERE "name" = 'Marismeño'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
