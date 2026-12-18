-- Equoria-899ag (Q-DESK-682 B). Posavac: Dot's color audit (Simcic et al. 2020, Fig. 2: Slovenian cohort 79% Bay, 5% Dark
-- Bay, 11% Chestnut, 3% Grey, 2% Black; Croatian cohort 67/17/2/3/11) shows Bay too rare and Black and Grey too common
-- in the game (about 64% Bay and Seal Brown, 20% Chestnut, 16% Black, 10% Grey before masking). Each family takes one
-- 5-point step in the research's direction, never to a quoted number: Grey g/g 0.90 -> 0.95 (G/g 0.05); true Black a/a
-- 0.2 -> 0.1375 (5 points of the E-based 0.8), the 0.0625 going to A/a 0.36 -> 0.41 and At/a 0.09 -> 0.1025 in the 0.8/0.2
-- split every bay breed keeps (Q-DESK-672). Chestnut, every other locus, markings, modifiers and shades do not move.
-- The derived bayBlackDistribution mean moves 541 -> 539 with the Agouti weights. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"A_Agouti": {"a/a": 0.1375, "A/a": 0.41, "A/A": 0.224, "A/At": 0.112, "At/At": 0.014, "At/a": 0.1025}, "G_Gray": {"g/g": 0.95, "G/g": 0.05}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 539, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Posavac'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
