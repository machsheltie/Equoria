-- Equoria-kzer0. Australian Riding Pony: Cr/Cr (cremello, perlino, smoky cream) becomes a founder genotype
-- at 1 in 200 (Q-DESK-681 default; one named registered Cremello). Existing horses keep their coats. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"Cr_Cream": {"n/n": 0.87162, "n/Cr": 0.12338, "Cr/Cr": 0.005}}'::jsonb
  ),
  '{allowedAlleles}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]}'::jsonb
)
WHERE "name" = 'Australian Riding Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
