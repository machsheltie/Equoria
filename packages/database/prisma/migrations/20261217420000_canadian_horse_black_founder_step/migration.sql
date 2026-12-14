-- Equoria-jpvze. Canadian horse founder colors, one fixed 5-point step (Q-DESK-682 B): Black 44 -> 49 percent of
-- genotype draws, taken in proportion from the Bay family (36 -> 32.79) and Chestnut (20 -> 18.21), because the
-- research names no over-represented family. The association's "about 70 percent black" is direction evidence only.
-- Shade splits, Grey, Cream and markings are unchanged. Existing horses keep their coats. Rerunnable.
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
      "E_Extension": {"e/e": 0.1821, "E/e": 0.4294, "E/E": 0.3885},
      "A_Agouti": {"a/a": 0.5991, "A/a": 0.2138, "A/A": 0.0855, "A/At": 0.0428, "At/At": 0.0053, "At/a": 0.0535}
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution": {"value": 553, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Canadian horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
