-- Equoria-s2j6x (Q-DESK-783 A). Cut the Comtois horse's white markings one small step for every horse of the breed.
-- The 2026 IFCE standard counts a facial stripe wider than half the nasal bridge, and white on the forelegs or above
-- mid-cannon, as defects. It gives no counts, so each move is one fixed step (Q-DESK-682), not a quoted figure.
-- Face: the wide white types are the ones the standard names, so only blaze falls 0.13 -> 0.08 and "none" rises
-- 0.35 -> 0.40; star, strip and snip stay. Legs: the per-leg chance of any marking falls 0.40 -> 0.35 and the leg type
-- mix moves one step shorter (coronet 0.30 -> 0.35, stocking 0.18 -> 0.13). The game has no fore/hind split, so the
-- foreleg rule is not encoded. The cap of four marked legs, colors and every other key stay. Data only and idempotent:
-- it sets absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.40, "star": 0.24, "strip": 0.16, "blaze": 0.08, "snip": 0.12},
    "legsGeneralProbability": 0.35,
    "legSpecificProbabilities": {"coronet": 0.35, "pastern": 0.28, "sock": 0.24, "stocking": 0.13}
  }'::jsonb
)
WHERE "name" = 'Comtois horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
