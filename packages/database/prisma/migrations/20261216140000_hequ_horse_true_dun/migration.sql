-- Equoria-0bo81. Admit true dun (D/nd2) to new Hequ horse founders at the rare default per
-- Q-DESK-752 (about 1 in 100 show dun). Existing horses keep their coats. Name-scoped and
-- rerunnable: each pass writes the same three keys. A missing map is replaced by an empty one
-- so unrelated profile data survives.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile"
  || jsonb_build_object(
    'allowedAlleles',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"D_Dun": ["D/nd2", "nd1/nd1", "nd1/nd2", "nd2/nd2"]}'::jsonb
  )
  || jsonb_build_object(
    'alleleWeights',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"D_Dun": {"D/nd2": 0.0139, "nd1/nd1": 0.0986, "nd1/nd2": 0.1479, "nd2/nd2": 0.7396}}'::jsonb
  )
  || jsonb_build_object(
    'shadeBias',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
      THEN "breedGeneticProfile" -> 'shadeBias'
      ELSE '{}'::jsonb
    END || '{"Bay Dun": {"standard": 1.0}, "Red Dun": {"standard": 1.0}, "Grulla": {"standard": 1.0}}'::jsonb
  )
WHERE "name" = 'Hequ horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
