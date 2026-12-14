-- Equoria-0jgk1. Connemara pony: Cr/Cr (cremello, perlino, smoky cream) becomes a founder genotype
-- at the rare default per Q-DESK-752 (1 in 100). Existing horses keep their coats. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"Cr_Cream": {"n/n": 0.65835, "n/Cr": 0.33165, "Cr/Cr": 0.01}}'::jsonb
  ),
  '{allowedAlleles}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]}'::jsonb
)
WHERE "name" = 'Connemara pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
