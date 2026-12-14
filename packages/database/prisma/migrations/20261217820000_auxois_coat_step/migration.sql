-- Equoria-z57yy (Q-DESK-682 B). Auxois: Dot's color audit (SFET breed description; IFCE-SIRE record tally) shows Bay and
-- Bay Roan too rare and Grey, plain Chestnut and Black too common. Each family takes one 5-point step in the research's
-- direction, never to a quoted number: Grey g/g 0.90 -> 0.95 (G/g 0.045, G/G 0.005); Roan Rn/rn 0.22 -> 0.27; Chestnut
-- e/e 0.30 -> 0.25 (E/e 0.48, E/E 0.27); Black a/a 0.20 -> 0.15, the 0.05 going to A/A and A/a in proportion with the
-- At split kept (A/A 0.2368, A/At 0.1184, At/At 0.0148, A/a 0.384, At/a 0.096). The derived bayBlackDistribution mean
-- moves 541 -> 539 with the Agouti weights. Every other key is left as it is. Data only and idempotent: it sets absolute
-- values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"E_Extension": {"e/e": 0.25, "E/e": 0.48, "E/E": 0.27}, "A_Agouti": {"a/a": 0.15, "A/a": 0.384, "A/A": 0.2368, "A/At": 0.1184, "At/At": 0.0148, "At/a": 0.096}, "G_Gray": {"g/g": 0.950, "G/g": 0.045, "G/G": 0.005}, "Rn_Roan": {"rn/rn": 0.73, "Rn/rn": 0.27}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 539, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Auxois'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
