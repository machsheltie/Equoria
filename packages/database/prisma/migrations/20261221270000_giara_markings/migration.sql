-- Equoria-hrsd9 (Q-DESK-783 A). Lower the Giara Horse's face and leg white one small step for every horse of the breed.
-- The Italian ministry breed profile says white is very rare and white was not seen in the isolated plateau groups. Face white
-- 45% -> 40%: strip 0.12 -> 0.10, blaze 0.05 -> 0.04, snip 0.08 -> 0.06, given to none 0.55 -> 0.60 (star 0.20 kept).
-- Legs: one step only, the per-leg chance of any marking falls 0.22 -> 0.17; the leg type mix is unchanged
-- (coronet 0.42, pastern 0.30, sock 0.16, stocking 0.12). No key moves over 5 points. Colors and every other key are left as they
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
    "face": {"none": 0.60, "star": 0.20, "strip": 0.10, "blaze": 0.04, "snip": 0.06},
    "legsGeneralProbability": 0.17,
    "legSpecificProbabilities": {"coronet": 0.42, "pastern": 0.30, "sock": 0.16, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Giara Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
