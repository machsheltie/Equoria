-- Equoria-zereb (Q-DESK-682 B). Yili horse: Dot's color audit (XJAU and Ili Stud, 90 horses sampled in 2007: Bay 38.9%,
-- Chestnut 34.4%, Black 23.3%, Grey 2.2% (Qing), other 1.2%) shows Grey and the Bay family too common and Black too rare
-- in the game (56% Bay family, 30% Chestnut, 14% Black, before 12% Grey). Each takes one 5-point step in the research's
-- direction, never to a quoted number: G_Gray g/g 0.88 -> 0.93, G/g 0.12 -> 0.07; A_Agouti a/a 0.2 -> 0.2714 (5 points of
-- the E-based 0.7, so true Black 14% -> 19% and the Bay family 56% -> 51%), the 0.0714 taken from the other Agouti
-- genotypes in proportion. Chestnut, every other locus, markings, modifiers and shades do not move. The derived
-- bayBlackDistribution mean moves 542 -> 544 with the Agouti weights. Data only and idempotent: it sets absolute values,
-- so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"A_Agouti": {"a/a": 0.2714, "A/a": 0.3643, "A/A": 0.1749, "A/At": 0.0874, "At/At": 0.0109, "At/a": 0.0911}, "G_Gray": {"g/g": 0.93, "G/g": 0.07}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 544, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Yili horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
