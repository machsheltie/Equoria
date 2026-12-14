-- Equoria-wumgt. Coldblood Trotter founder base colors, one 5-point step from the original contract:
-- Black 24.5% (+5), Chestnut 30% (-5), Bay family stays 45.5% (Q-DESK-682 B). Existing horses keep their coats. Rerunnable.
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
      "E_Extension": {"e/e": 0.30, "E/e": 0.4523, "E/E": 0.2477},
      "A_Agouti": {"a/a": 0.35, "A/a": 0.3342, "A/A": 0.1486, "A/At": 0.0743, "At/At": 0.0093, "At/a": 0.0836}
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution": {"value": 546, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Coldblood Trotter'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
