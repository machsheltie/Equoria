-- Equoria-3edyc (Q-DESK-682 B). Jeju horse: Dot's color audit (Kim et al. 2015, 1,462 native horses managed in Jeju
-- Province; 2012 Wolla study of selected patched animals) shows Grey and Tobiano far rarer in the seed than in the native
-- cohort, and the rare two-copy founders the cohort documents (0.2% Grey, 0.1% Tobiano) missing. Each family takes one
-- 5-point step in the research's direction, never to a quoted number: Grey 12% -> 17% (g/g 0.88 -> 0.83, G/g 0.12 ->
-- 0.165, new G/G 0.005) and Tobiano 5% -> 10% (to/to 0.95 -> 0.90, TO/to 0.05 -> 0.095, new TO/TO 0.005). The two-copy
-- shares are the very rare founder roll of Q-DESK-681 A (about 1 in 200); the gene is known. Dun, Roan, Cream, Chestnut,
-- Agouti, markings and modifiers do not move (the assays do not validate them). Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END) || '{"G_Gray": ["g/g", "G/g", "G/G"], "TO_Tobiano": ["to/to", "TO/to", "TO/TO"]}'::jsonb,
  'alleleWeights',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"G_Gray": {"g/g": 0.83, "G/g": 0.165, "G/G": 0.005}, "TO_Tobiano": {"to/to": 0.9, "TO/to": 0.095, "TO/TO": 0.005}}'::jsonb
)
WHERE "name" = 'Jeju horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
