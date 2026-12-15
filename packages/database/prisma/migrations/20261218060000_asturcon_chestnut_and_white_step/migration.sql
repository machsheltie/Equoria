-- Equoria-ogbfd (Q-DESK-682 B, Q-DESK-783 A). Correct the Asturcon founder colors per Dot's color audit in one small step.
-- The official 2011 coat count (1,678 Black, 580 Bay, 12 Chestnut) and the studbook program (a forehead star is the only
-- white allowed) point to much less Chestnut, more Bay, and less white. Chestnut falls 10 -> 5 points of the starting
-- horses: e/e 0.10 -> 0.05 and E/e 0.40 -> 0.45 (E/E 0.50 kept, so every carrier gene stays). The Agouti weights move so
-- the Bay family (with Seal Brown) rises 18 -> 22.8 points and Black stays 72 -> 72.2 (no family moves more than 5 points):
-- a/a 0.80 -> 0.76 and the A copies keep the 80 / 20 split of A and At (Q-DESK-672): A/a 0.144, At/a 0.036, A/A 0.0384,
-- A/At 0.0192, At/At 0.0024. The derived bay-to-black tendency mean follows the rule: 557 -> 556. White markings take one
-- small step: strip 0.05 -> 0.04, blaze 0.02 -> 0.015, snip 0.03 -> 0.025 (2 points together) given to none 0.62 -> 0.64,
-- the star stays 0.28; the per-leg chance falls 0.20 -> 0.15. Rabicano, sooty, flaxen, pangare, shades and every other key
-- are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
-- their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{alleleWeights}',
      -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
      CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
        THEN "breedGeneticProfile" -> 'alleleWeights'
        ELSE '{}'::jsonb
      END || '{
        "E_Extension": {"e/e": 0.05, "E/e": 0.45, "E/E": 0.5},
        "A_Agouti": {"a/a": 0.76, "A/a": 0.144, "A/A": 0.0384, "A/At": 0.0192, "At/At": 0.0024, "At/a": 0.036}
      }'::jsonb
    ),
    '{markingBias}',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
      THEN "breedGeneticProfile" -> 'markingBias'
      ELSE '{}'::jsonb
    END || '{
      "face": {"none": 0.64, "star": 0.28, "strip": 0.04, "blaze": 0.015, "snip": 0.025},
      "legsGeneralProbability": 0.15
    }'::jsonb
  ),
  '{appearanceTendencyMeans}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{
    "bayBlackDistribution": {"value": 556, "status": "derived"}
  }'::jsonb
)
WHERE "name" = 'Asturcón'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
