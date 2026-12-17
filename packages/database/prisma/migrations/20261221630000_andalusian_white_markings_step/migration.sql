-- Equoria-k01o5 (Q-DESK-783 A). Cut the Andalusian's white leg markings one small step for every horse of the
-- breed. Dot's count: 25% of Spanish studbook horses have any leg white.
-- Face white already took its small step in Equoria-bdfp3 (55% -> 50%), so the face is left alone here.
-- Legs: the per-leg chance of any marking falls 0.30 -> 0.25. The leg type mix (coronet 0.35, pastern 0.30, sock 0.22,
-- stocking 0.13) is left as it was: the evidence gives no leg geometry. The cap of four marked legs, colors and every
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
    "legsGeneralProbability": 0.25,
    "legSpecificProbabilities": {"coronet": 0.35, "pastern": 0.30, "sock": 0.22, "stocking": 0.13}
  }'::jsonb
)
WHERE "name" = 'Andalusian'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
