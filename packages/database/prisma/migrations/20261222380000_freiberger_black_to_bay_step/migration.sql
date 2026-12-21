-- Equoria-8iuxn (Q-DESK-682 B). Freiberger: Federici et al. 2015 (Schweizer Archiv fuer Tierheilkunde 157(7):391-398) counted
-- 974 purebred 3-year-old Freibergers in 2009: 62.8% brown (bay), 34.7% chestnut, 0.8% black. The game showed 13% visible
-- Black, so true Black takes one 5-point step toward Bay, never to the quoted number: a/a 0.2 -> 0.123 (visible Black 13% ->
-- 8%), the freed 0.077 going to A/a 0.36 -> 0.4216 and At/a 0.09 -> 0.1054 in the 0.8/0.2 split every bay breed keeps
-- (Q-DESK-672). A/A, A/At, At/At, Chestnut, every other locus, markings, modifiers and shades do not move. The derived
-- bayBlackDistribution mean moves 541 -> 539 with the Agouti weights. Data only and idempotent: it sets absolute values, so
-- it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"A_Agouti": {"a/a": 0.123, "A/a": 0.4216, "A/A": 0.224, "A/At": 0.112, "At/At": 0.014, "At/a": 0.1054}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 539, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Freiberger'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
