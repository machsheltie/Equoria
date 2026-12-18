-- Equoria-jdfgw (Q-DESK-682 B). Kustanai: Dot's color audit (Amandykova et al. 2022: more than 100 Kustanay breeding
-- animals across three regions, about 60% Chestnut and 40% Bay) shows Chestnut too rare and Black too common in the game
-- (about 32% Chestnut, 47.6% Bay and Seal Brown, 20.4% Black before 10% Grey and 8% Roan). Each family takes one 5-point
-- step in the research's direction, never to a quoted number: E_Extension e/e 0.32 -> 0.37 (E/e 0.42 -> 0.39, E/E 0.26
-- -> 0.24); A_Agouti a/a 0.30 -> 0.2444 (5 points of the E-based 0.68 -> 0.63), the 0.0556 going to the other Agouti
-- genotypes in proportion so Bay and Seal Brown together and their split stay as they were. Grey, Roan, every other
-- locus, markings, modifiers and shades do not move. The derived bayBlackDistribution mean moves 545 -> 543 with the
-- Agouti weights. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
-- their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"E_Extension": {"e/e": 0.37, "E/e": 0.39, "E/E": 0.24}, "A_Agouti": {"a/a": 0.2444, "A/a": 0.3886, "A/A": 0.1727, "A/At": 0.0864, "At/At": 0.0108, "At/a": 0.0971}}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"bayBlackDistribution": {"value": 543, "status": "derived"}}'::jsonb
)
WHERE "name" = 'Kustanai'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
