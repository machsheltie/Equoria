-- Equoria-srsyo (Q-DESK-783 A). Cut the Dartmoor pony's white face and leg markings one small step for every horse of
-- the breed. Walker's historical home-book tallies (n=1,779) show face white on 36% and leg white on 23%.
-- Face: none 0.55 -> 0.60; star 0.20 -> 0.18, strip 0.12 -> 0.11, blaze 0.05 -> 0.04, snip 0.08 -> 0.07 (5 points together).
-- Legs: the per-leg chance of any marking falls 0.25 -> 0.20. The leg type mix (coronet 0.40, pastern 0.30, sock 0.18,
-- stocking 0.12) is left as it was: the evidence gives no leg geometry. The cap of four marked legs, colors and every
-- other key stay. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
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
    "face": {"none": 0.6, "star": 0.18, "strip": 0.11, "blaze": 0.04, "snip": 0.07},
    "legsGeneralProbability": 0.2,
    "legSpecificProbabilities": {"coronet": 0.40, "pastern": 0.30, "sock": 0.18, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Dartmoor pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
