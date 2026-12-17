-- Equoria-cjkuq (Q-DESK-783 A). Cut the Croatian Coldblood's white face and leg markings one small step for every horse of the breed.
-- The Croatian breeding program prefers no or small marks and only tolerates larger ones.
-- Face: none 0.40 -> 0.45; the white types scale down together: star 0.24 -> 0.22, strip 0.16 -> 0.15, blaze 0.10 -> 0.09,
-- snip 0.10 -> 0.09. Legs: the per-leg chance of any marking falls 0.40 -> 0.35. The leg type mix (coronet 0.30, pastern 0.28,
-- sock 0.24, stocking 0.18), the cap of four marked legs, colors and every other key stay. Data only and idempotent: it sets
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
    "face": {"none": 0.45, "star": 0.22, "strip": 0.15, "blaze": 0.09, "snip": 0.09},
    "legsGeneralProbability": 0.35
  }'::jsonb
)
WHERE "name" = 'Croatian Coldblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
