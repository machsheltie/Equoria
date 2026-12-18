-- Equoria-qb08e. Australian Pony: Cr/Cr (cremello, perlino, smoky cream) becomes a founder genotype at about
-- 1 in 200 (Q-DESK-681 A: the stud book lists Cremello and Perlino, a registered colour whose gene is known).
-- The 0.005 comes out of n/n (0.842 -> 0.837); n/Cr stays 0.158, so palomino and buckskin do not move
-- (Q-DESK-721 A). Existing horses keep their coats. Data only, name-scoped and rerunnable: it sets absolute values.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"Cr_Cream": {"n/n": 0.837, "n/Cr": 0.158, "Cr/Cr": 0.005}}'::jsonb
  ),
  '{allowedAlleles}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]}'::jsonb
)
WHERE "name" = 'Australian Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
