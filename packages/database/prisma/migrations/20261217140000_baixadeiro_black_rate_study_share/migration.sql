-- Equoria-eb2io. Baixadeiro: the Black founder rate moves from the interim rare default of 1 in 100
-- (Equoria-8j7tw, Q-DESK-752) to the 2016 coat study's own share, one Black horse in 305 (0.33
-- percent), per Dot's batch-02 research. The other families keep their original shares of the rest
-- (each study share / 0.97, then x 0.9967), so the gray, roan, E and A weights are re-solved; cream
-- and the shade maps are unchanged. The mean for bayBlackDistribution follows the new A weights.
-- Existing horses keep their coats. Name-scoped and rerunnable: each pass writes the same keys from
-- the seed file backend/data/breeds/Baixadeiro.txt. A missing map is replaced by an empty one so
-- unrelated profile data survives.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile"
  || jsonb_build_object(
    'alleleWeights',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"E_Extension":{"e/e":0.0902,"E/e":0.35,"E/E":0.5598},"A_Agouti":{"A/A":0.6339,"A/At":0.317,"At/At":0.0396,"a/a":0.0095},"G_Gray":{"g/g":0.4657,"G/g":0.4343,"G/G":0.1},"Rn_Roan":{"rn/rn":0.8235,"Rn/rn":0.1765}}'::jsonb
  )
  || jsonb_build_object(
    'appearanceTendencyMeans',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
      THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
      ELSE '{}'::jsonb
    END || '{"bayBlackDistribution":{"value":513,"status":"derived"}}'::jsonb
  )
WHERE "name" = 'Baixadeiro'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
