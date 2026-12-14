-- Equoria-4tzfe. Coldblood Trotter founder base colors: Black 35% and Chestnut 19.5% (shares swapped),
-- Bay family stays 45.5%. Existing horses keep their coats. Rerunnable.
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
      "E_Extension": {"e/e": 0.195, "E/e": 0.5202, "E/E": 0.2848},
      "A_Agouti": {"a/a": 0.4348, "A/a": 0.2907, "A/A": 0.1292, "A/At": 0.0646, "At/At": 0.0081, "At/a": 0.0726}
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution": {"value": 549, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Coldblood Trotter'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
