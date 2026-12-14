-- Equoria-187ql (Q-DESK-782 A). Cut the Italian Heavy Draft's stripe, blaze, snip and stocking white one small step for
-- every horse of the breed, keeping the star and the low leg white. The step is the color rule's size: no marking family
-- moves over 5 points. Face: strip 0.16 -> 0.14, blaze 0.16 -> 0.14, snip 0.14 -> 0.13 (5 points together), given to
-- none 0.30 -> 0.35; star stays 0.24. Legs: the per-leg chance of any marking falls 0.45 -> 0.41 and the type mix moves
-- off stockings (coronet 0.307, pastern 0.296, sock 0.275, stocking 0.122), so the per-leg chance of a coronet, pastern
-- or sock is unchanged while the per-leg stocking chance falls 0.09 -> 0.05. The cap of four marked legs stays. Colors
-- and every other key are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run
-- again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.35, "star": 0.24, "strip": 0.14, "blaze": 0.14, "snip": 0.13},
    "legsGeneralProbability": 0.41,
    "legSpecificProbabilities": {"coronet": 0.307, "pastern": 0.296, "sock": 0.275, "stocking": 0.122}
  }'::jsonb
)
WHERE "name" = 'Italian Heavy Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
