-- Equoria-8j7tw. Baixadeiro: Black (a/a, smoky black with cream) joins the starting list at the rare
-- default per Q-DESK-752 (1 in 100 founders; the 2016 coat study counted one Black horse), carved
-- proportionally from every other family, so gray, roan, E, A and cream weights are re-solved and the
-- Black shade map is added. Existing horses keep their coats. Name-scoped and rerunnable: each pass
-- writes the same five keys from the seed file backend/data/breeds/Baixadeiro.txt. A missing map is
-- replaced by an empty one so unrelated profile data survives.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile"
  || jsonb_build_object(
    'allowedAlleles',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"A_Agouti":["A/A","A/At","At/At","a/a"]}'::jsonb
  )
  || jsonb_build_object(
    'alleleWeights',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"E_Extension":{"e/e":0.0887,"E/e":0.35,"E/E":0.5613},"A_Agouti":{"A/A":0.6218,"A/At":0.311,"At/At":0.0389,"a/a":0.0283},"Cr_Cream":{"n/n":0.8274,"n/Cr":0.1726},"G_Gray":{"g/g":0.4693,"G/g":0.4307,"G/G":0.1},"Rn_Roan":{"rn/rn":0.826,"Rn/rn":0.174}}'::jsonb
  )
  || jsonb_build_object(
    'shadeBias',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
      THEN "breedGeneticProfile" -> 'shadeBias'
      ELSE '{}'::jsonb
    END || '{"Black":{"standard":0.77,"faded":0.23}}'::jsonb
  )
  || jsonb_build_object(
    'appearanceTendencyMeans',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
      THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
      ELSE '{}'::jsonb
    END || '{"bayBlackDistribution":{"value":515,"status":"derived"}}'::jsonb
  )
WHERE "name" = 'Baixadeiro'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
