-- Equoria-jpaka. Borana founder colors, one fixed 5-point step toward Bay (Q-DESK-682 B, Q-DESK-680 A): Bay family
-- 85.5 -> 90.5 percent of genotype draws, taken half from Black (9.5 -> 7.0) and half from Chestnut (5.0 -> 2.5). The
-- home-population field description (Kefena et al. 2012, Bay throughout the Megga population) is direction evidence only.
-- Recessive carriage stays; the Seal Brown share of the Bay family stays 12 percent. Shade splits, markings and every
-- other locus are unchanged. Existing horses keep their coats. Rerunnable.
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
      "E_Extension": {"e/e": 0.025, "E/e": 0.425, "E/E": 0.55},
      "A_Agouti": {"a/a": 0.0718, "A/a": 0.3713, "A/A": 0.2970, "A/At": 0.1485, "At/At": 0.0186, "At/a": 0.0928}
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution": {"value": 534, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Borana'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
