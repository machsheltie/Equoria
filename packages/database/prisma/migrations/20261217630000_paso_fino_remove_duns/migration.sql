-- Equoria-lzmqh (Q-DESK-756 C). Bay Dun, Red Dun and Grulla leave the Paso Fino starting mix (about 3.6 in 100 before).
-- The D allele is removed from the allowed list and the weights; the three non-dun genotypes keep their proportions
-- (0.1 : 0.15 : 0.71 becomes 0.1042 : 0.1563 : 0.7395, totalling 1). Data only and idempotent: it sets whole keys to
-- absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"D_Dun":["nd1/nd1","nd1/nd2","nd2/nd2"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"D_Dun":{"nd1/nd1":0.1042,"nd1/nd2":0.1563,"nd2/nd2":0.7395}}'::jsonb
)
WHERE "name" = 'Paso Fino'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
