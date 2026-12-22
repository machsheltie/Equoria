-- Equoria-8fwqq (Q-DESK-682 B, Q-DESK-681, Q-DESK-760). Waler: Grey G/g 0.10 -> 0.15, Extension e/e 0.30 -> 0.25, single Cream
-- n/Cr 0.07 -> 0.02, no double-Cream founder (Cr/Cr weight 0) and Tobiano added at TO/to 0.05 (no TO/TO founders).
-- Seed: backend/data/breeds/Waler.txt. Data only and idempotent: it sets absolute values for these keys, so it is safe to run
-- again. Existing horses keep their stored genes and coats: no horses row is touched.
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
  END || '{"E_Extension":{"e/e":0.25,"E/e":0.47,"E/E":0.28},"Cr_Cream":{"n/n":0.98,"n/Cr":0.02,"Cr/Cr":0},"G_Gray":{"g/g":0.85,"G/g":0.15},"TO_Tobiano":{"to/to":0.95,"TO/to":0.05}}'::jsonb
)
WHERE "name" = 'Waler'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
