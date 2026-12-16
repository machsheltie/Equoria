-- Equoria-l3r4r (Q-DESK-681 A, Q-DESK-680, Q-DESK-760). Lipizzan gains four rare one-copy founder rolls, each about 1 in
-- 200 (0.005): single Cream (n/Cr), W20 (W20/w), SB1 (SB1/n) and SW2 (SW2/n). Each is known from only a few registered
-- purebred Lipizzans, so none sets a breed rate. No two-copy founder is seeded; breeding keeps any viable genotype whose
-- alleles belong to the breed. Classic Roan stays absent. Data only and idempotent: absolute values make repeat
-- application safe, and only the Lipizzan row is touched. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":["n/n","n/Cr"],"W_DominantWhite":["w/w","W20/w"],"SB1_Sabino1":["n/n","SB1/n"],"SW_SplashWhite":["n/n","SW2/n"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"W_DominantWhite":{"w/w":0.995,"W20/w":0.005},"SB1_Sabino1":{"n/n":0.995,"SB1/n":0.005},"SW_SplashWhite":{"n/n":0.995,"SW2/n":0.005}}'::jsonb
)
WHERE "name" = 'Lipizzan'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
