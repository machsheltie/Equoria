-- Equoria-juw85. Budyonny founder colors move one 5-point step toward the breed's core herd:
-- Chestnut 55 (was 50), Black 10 (was 15), Grey 5 (was 10). Existing horses keep their coats. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{
      "E_Extension": {"e/e": 0.55, "E/e": 0.315, "E/E": 0.135},
      "A_Agouti": {"a/a": 0.2223, "A/a": 0.3733, "A/A": 0.1991, "A/At": 0.0996, "At/At": 0.0124, "At/a": 0.0933},
      "G_Gray": {"g/g": 0.95, "G/g": 0.0425, "G/G": 0.0075}
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution": {"value": 542, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Budyonny'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
