-- Equoria-i51yi (Q-DESK-783 A). Cut the Dülmener's white face and leg markings one small step for every horse of the
-- breed. The Westfalen breeding programme (November 2023) calls white marks undesirable.
-- Face: none 0.60 -> 0.65; star 0.18 -> 0.16, strip 0.10 -> 0.09, blaze 0.04 -> 0.03, snip 0.08 -> 0.07 (5 points
-- together). Legs: the per-leg chance of any marking falls 0.20 -> 0.15. The leg type mix (coronet 0.40, pastern 0.30,
-- sock 0.18, stocking 0.12) is left as it was. The cap of four marked legs, colors and every other key stay. Data only
-- and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.65, "star": 0.16, "strip": 0.09, "blaze": 0.03, "snip": 0.07},
    "legsGeneralProbability": 0.15,
    "legSpecificProbabilities": {"coronet": 0.40, "pastern": 0.30, "sock": 0.18, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Dülmener'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
