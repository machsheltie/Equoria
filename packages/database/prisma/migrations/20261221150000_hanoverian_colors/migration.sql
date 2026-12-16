-- Equoria-dlqfy (Q-DESK-681 A). Hanoverian horse: W20 (an enhancer that only adds white to the horse's own coat) was
-- found in the Hanoverian sample of Avila et al. 2022, Table 2. A sample cannot set a breed-wide rate, so one-copy W20/w
-- becomes a very rare starter roll, about 1 in 200 (0.005); never two copies. No Cream, pinto or other allele and no
-- other weight changes. Data only and idempotent: absolute values make repeat application safe. Existing horses keep
-- their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb
)
WHERE "name" = 'Hanoverian horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
