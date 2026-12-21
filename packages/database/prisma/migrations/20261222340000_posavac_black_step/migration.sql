-- Equoria-899ag (Q-DESK-682): Posavac, second 5-point step Black -> Bay on the agouti locus. Counted Croatian purebred sample
-- (Paprika and Ivankovic, Stocarstvo 59 (2005), n=107: bay types 95 percent, black 2-3 percent) shows Black far below the game's 11 percent
-- visible Black and Bay family above its 69 percent. True Black a/a 0.1375 -> 0.075 (visible Black 11 -> 6 percent of founders) and the
-- receiving Bay family (bay plus seal brown) +5 points (69 -> 74 percent), placed in the 0.8/0.2 split every bay breed keeps
-- (Q-DESK-672): A/a 0.41 -> 0.46 and At/a 0.1025 -> 0.115; A/A, A/At and At/At do not move. The derived bayBlackDistribution
-- mean follows the Agouti weights by the stored conversion rule (539 -> 538). Chestnut, Grey, Roan, every other locus, markings,
-- modifiers and shades do not move. Data only, name-scoped and idempotent: it sets absolute values. Existing horses keep their coats
-- (no horses row is touched).
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"A_Agouti": {"a/a": 0.075, "A/a": 0.46, "A/A": 0.224, "A/At": 0.112, "At/At": 0.014, "At/a": 0.115}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 538, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Posavac'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
