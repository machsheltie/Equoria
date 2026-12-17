-- Equoria-lzgzb (Q-DESK-783 A). Cut the Fjord horse's white face and leg markings one small step for every horse of the breed.
-- The Norwegian breeding plan accepts no ordinary leg white and, within its scope, only a small forehead star; other face white
-- disqualifies.
-- Face: none 0.70 -> 0.75; the disqualified types scale down: strip 0.06 -> 0.04, blaze 0.03 -> 0.02, snip 0.05 -> 0.03
-- (star 0.16 kept). Legs: the per-leg chance of any marking falls 0.10 -> 0.05. The leg type mix (coronet 0.45, pastern 0.30,
-- sock 0.15, stocking 0.10), the cap of two marked legs, colors and every other key stay. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.75, "star": 0.16, "strip": 0.04, "blaze": 0.02, "snip": 0.03},
    "legsGeneralProbability": 0.05
  }'::jsonb
)
WHERE "name" = 'Fjord horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
