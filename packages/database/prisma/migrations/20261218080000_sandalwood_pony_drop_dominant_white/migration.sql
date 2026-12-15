-- Equoria-f9ys0 (Q-DESK-743 B, Q-DESK-744, Q-DESK-783 A). Sandalwood Pony: the unsupported dominant-white stand-in is removed and
-- the white marking rates take one small step. The survey's white ("albino") label does not verify any dominant white gene,
-- so W_DominantWhite goes back to w/w only (W4/w 0.0196 and the W4/W4 disallow are removed) and the 2 percent is redistributed
-- proportionally: every other locus was fitted on the horses white leaves, so dropping the pair scales every other coat's
-- share by 100 / 98.04 with no other weight moved. Tobiano (skewbald) is unverified and kept as it was. The 2020 survey found a
-- face mark on only 8 of 102 ponies and a leg mark on only 8 of 102, so the white markings move one 5-point step: face strip
-- 0.12 -> 0.10, blaze 0.05 -> 0.04, snip 0.08 -> 0.06 (given to none 0.55 -> 0.60), per-leg chance 0.25 -> 0.20. Every other
-- key is left as it is. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
-- their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{allowedAlleles,W_DominantWhite}',
        '["w/w"]'::jsonb
      ),
      '{alleleWeights,W_DominantWhite}',
      '{"w/w": 1.0}'::jsonb
    ),
    '{disallowedCombinations}',
    '{}'::jsonb
  ),
  '{markingBias}',
  ("breedGeneticProfile" -> 'markingBias')
    || '{"face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.04, "snip": 0.06}, "legsGeneralProbability": 0.2}'::jsonb
)
WHERE "name" = 'Sandalwood Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object';
