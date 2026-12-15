-- Equoria-1k5hh (Q-DESK-682 B). Heck horse: the keeper accounts of the Sababurg and Knuell herds describe a line selected toward
-- a mouse-grey (mouse-dun) body with dark points and a dorsal stripe, while the starters were 45% Grulla, about 38% Bay Dun,
-- 7% Seal Dun and 10% Red Dun. So Grulla moves one 5-point step up, never to a quoted number, and the 5 points come from
-- the Bay Dun and Seal Dun families in proportion (Red Dun, Dun, Extension and every other key stay): A_Agouti a/a 0.50 -> 0.5556,
-- the other five pairs scaled by 0.8888 (A/a 0.28 -> 0.2489, A/A 0.096 -> 0.0853, A/At 0.048 -> 0.0427, At/At 0.006 -> 0.0053,
-- At/a 0.07 -> 0.0622). The derived bayBlackDistribution mean follows the rule: 551 -> 552. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional keys: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"A_Agouti": {"a/a": 0.5556, "A/a": 0.2489, "A/A": 0.0853, "A/At": 0.0427, "At/At": 0.0053, "At/a": 0.0622}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 552, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Heck horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
