-- Equoria-62z0l (Q-DESK-683). Appaloosa white-marking gene carrier rates: Sabino 1 carriers 8% -> 1.35% (0 of 221 tested); Frame Overo 3% -> 2.13% (1 of 221 tested).
-- Existing horses keep their coats. Data-only, rerunnable, scoped to the breed name.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    -- A missing key would pass SQL NULL to jsonb_set and erase the profile, so fall back to an empty object.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"O_FrameOvero":["n/n","O/n"],"SB1_Sabino1":["n/n","SB1/n"]}'::jsonb
  ),
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"O_FrameOvero":{"n/n":0.9787,"O/n":0.0213},"SB1_Sabino1":{"n/n":0.9865,"SB1/n":0.0135}}'::jsonb
)
WHERE "name" = 'Appaloosa'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
