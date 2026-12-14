-- Equoria-qy920 (Q-DESK-683). American Belgian Draft white-marking gene carrier rates: Sabino 1 carriers 20% -> 13.9% (0 of 20 sequenced); W20 added at 18% one copy, 1% two copies (10% allele, Hardy-Weinberg).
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
    END || '{"W_DominantWhite":["w/w","W20/w","W20/W20"],"SB1_Sabino1":["n/n","SB1/n"]}'::jsonb
  ),
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"W_DominantWhite":{"w/w":0.81,"W20/w":0.18,"W20/W20":0.01},"SB1_Sabino1":{"n/n":0.861,"SB1/n":0.139}}'::jsonb
)
WHERE "name" = 'American Belgian Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
