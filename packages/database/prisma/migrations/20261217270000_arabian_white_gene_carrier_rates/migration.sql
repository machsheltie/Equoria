-- Equoria-8vdqf (Q-DESK-683). Arabian white-marking gene carrier rates: Sabino 1 carriers 15% -> 1.6% (0 of 186 tested); W20 carriers 2.47% added (1.2% allele, Hardy-Weinberg).
-- Existing horses keep their coats. Data-only, rerunnable, scoped to the breed name.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    -- A missing key would pass SQL NULL to jsonb_set and erase the profile, so fall back to an empty object.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"W_DominantWhite":["w/w","W3/w","W20/w"],"SB1_Sabino1":["n/n","SB1/n"]}'::jsonb
  ),
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"W_DominantWhite":{"w/w":0.9733,"W3/w":0.002,"W20/w":0.0247},"SB1_Sabino1":{"n/n":0.984,"SB1/n":0.016}}'::jsonb
)
WHERE "name" = 'Arabian'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
