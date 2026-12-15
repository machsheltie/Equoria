-- Equoria-3x5ap (Dot color audit, Q-DESK-680 A, Q-DESK-681 A, Q-DESK-684, Q-DESK-760). Finnhorse: the 10% Sabino 1
-- carriers are removed. Kvist et al. typed 59 deliberately selected high-white or blue-eyed horses and 10 unmarked ones and
-- found no Sabino 1 in any, so the breed's sabino-like white has no Sabino 1 cause and no stand-in gene is put there.
-- W20 (a named registered example, Tintin Vanilja) starts as a very rare roll, 1 in 200 founders carved from w/w. W20 only
-- adds face, leg and (at two copies) body white to the horse's own color. The face and leg white in markingBias, Splash White,
-- Silver, Cream, Grey and Roan are untouched. Existing horses keep their coats; only the breed row changes. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"SB1_Sabino1": {"n/n": 1}, "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.005, "W20/W20": 0}}'::jsonb
  ),
  '{allowedAlleles}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"SB1_Sabino1": ["n/n"], "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]}'::jsonb
)
WHERE "name" = 'Finnhorse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
