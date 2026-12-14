-- Equoria-ftq41. Chincoteague pony: splash white 1 is admitted to the founder profile
-- (Q-DESK-665 answered A: breeds that really carry splash white get it). The ICPA breed standard names
-- Splash White 1, alone and with Tobiano; the research gives presence only, no rate, so the
-- rare-known-gene default of about 1 in 200 founders applies (Q-DESK-681 A): n/n 0.995, SW1/n 0.005.
-- Every other weight is unchanged (the splash locus rolls independently). Existing horses keep their
-- coats. Name-scoped and rerunnable: each pass writes the same two keys, as in the seed file
-- backend/data/breeds/Chincoteague pony.txt. A missing map is replaced by an empty one so unrelated
-- profile data survives.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile"
  || jsonb_build_object(
    'allowedAlleles',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"SW_SplashWhite":["n/n","SW1/n"]}'::jsonb
  )
  || jsonb_build_object(
    'alleleWeights',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"SW_SplashWhite":{"n/n":0.995,"SW1/n":0.005}}'::jsonb
  )
WHERE "name" = 'Chincoteague pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
