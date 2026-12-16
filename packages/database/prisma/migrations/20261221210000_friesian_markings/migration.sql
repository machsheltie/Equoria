-- Equoria-9dovn (Q-DESK-783 A). Lower the Friesian's strip, snip and leg white one small step for every horse of the
-- breed. The KFPS inspection rules allow only a small forehead mark, so the star is kept. Face: strip 0.03 -> 0.02,
-- snip 0.03 -> 0.02, given to none 0.70 -> 0.72 (star 0.24 and blaze 0.00 unchanged). Legs: the per-leg chance of any
-- marking falls 0.05 -> 0.04 and the mix moves off higher white (coronet 0.58, pastern 0.32, sock 0.08, stocking 0.02).
-- No key moves over 5 points. Colors and every other key are left as they are. Data only and idempotent: it sets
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
    "face": {"none": 0.72, "star": 0.24, "strip": 0.02, "blaze": 0.00, "snip": 0.02},
    "legsGeneralProbability": 0.04,
    "legSpecificProbabilities": {"coronet": 0.58, "pastern": 0.32, "sock": 0.08, "stocking": 0.02}
  }'::jsonb
)
WHERE "name" = 'Friesian'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
