-- Equoria-xg1ds (Q-DESK-783 A). Cut the Groningen Horse's white face and leg markings one small step for every horse of
-- the breed. The Dutch breed conservation body (SZH) describes restrained, ordinary white as typical.
-- Face: none 0.45 -> 0.50; star 0.24 -> 0.22, strip 0.14 -> 0.13, blaze 0.08 -> 0.07, snip 0.09 -> 0.08 (5 points together).
-- Legs: the per-leg chance of any marking falls 0.30 -> 0.25, and the type mix moves one step toward shorter white
-- (coronet 0.34 -> 0.37, pastern 0.30 -> 0.33, sock 0.22 -> 0.19, stocking 0.14 -> 0.11). The cap of four marked legs,
-- colors and every other key stay. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.5, "star": 0.22, "strip": 0.13, "blaze": 0.07, "snip": 0.08},
    "legsGeneralProbability": 0.25,
    "legSpecificProbabilities": {"coronet": 0.37, "pastern": 0.33, "sock": 0.19, "stocking": 0.11}
  }'::jsonb
)
WHERE "name" = 'Groningen Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
