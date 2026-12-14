-- Equoria-fx4xa. Comtois horse founder colors, one fixed step (Q-DESK-682): Chestnut 55%, Bay family 33%,
-- Black 12%; Silver on 15% of starting horses. Existing horses keep their coats. Rerunnable.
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
      "E_Extension": {"e/e": 0.55, "E/e": 0.3375, "E/E": 0.1125},
      "A_Agouti": {"a/a": 0.2667, "A/a": 0.352, "A/A": 0.1877, "A/At": 0.0939, "At/At": 0.0117, "At/a": 0.088},
      "Z_Silver": {"n/n": 0.85, "Z/n": 0.15}
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution": {"value": 543, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Comtois horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
