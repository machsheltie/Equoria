-- Equoria-hvo8m (Q-DESK-783 A). Cut the Konik's white face and leg markings one small step for every horse of the breed.
-- The PZHK studbook allows no ordinary leg white and only a very small head mark in mares.
-- Face: none 0.78 -> 0.83, star 0.14 -> 0.09 (strip 0.04, blaze 0, snip 0.04 kept). Legs: the leg type mix moves one step toward
-- smaller marks (coronet 0.45 -> 0.50, sock 0.15 -> 0.10; pastern 0.30 and stocking 0.10 kept). The per-leg chance 0.08, the cap of
-- two marked legs, colors and every other key stay. Data only and idempotent: it sets absolute values, so it is safe to run again.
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
    "face": {"none": 0.83, "star": 0.09, "strip": 0.04, "blaze": 0, "snip": 0.04},
    "legSpecificProbabilities": {"coronet": 0.5, "pastern": 0.3, "sock": 0.1, "stocking": 0.1}
  }'::jsonb
)
WHERE "name" = 'Konik'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
