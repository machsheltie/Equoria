-- Equoria-wupyn (Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Swiss Warmblood: Black takes one 5-point step into the Bay family
-- (A_Agouti a/a 0.20 -> 0.15, the other five weights x 1.0625) and Tobiano is added at 1 in 200 (TO/to 0.005, no TO/TO).
-- Seed: backend/data/breeds/Swiss Warmblood.txt. Data only and idempotent: it sets absolute values for these keys, so it
-- is safe to run again. Existing horses keep their stored genes and coats: no horses row is touched.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"TO_Tobiano":["to/to","TO/to"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"A_Agouti":{"a/a":0.15,"A/a":0.408,"A/A":0.2176,"A/At":0.1088,"At/At":0.0136,"At/a":0.102},"TO_Tobiano":{"to/to":0.995,"TO/to":0.005}}'::jsonb
)
WHERE "name" = 'Swiss Warmblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
