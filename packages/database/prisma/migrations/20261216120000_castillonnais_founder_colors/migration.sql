-- Equoria-al5q2. Correct the Castillonnais founder profile only. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "E_Extension": {"E/e": 0.3814, "E/E": 0.6186},
    "A_Agouti": {"A/a": 0.40, "A/A": 0.32, "A/At": 0.16, "At/At": 0.02, "At/a": 0.10}
  }'::jsonb
) || '{
  "markingBias": {
    "face": {"none": 0.78, "star": 0.22},
    "legsGeneralProbability": 0.095,
    "legSpecificProbabilities": {"coronet": 1.0},
    "maxLegsMarked": 1
  }
}'::jsonb
WHERE "name" = 'Castillonnais'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
