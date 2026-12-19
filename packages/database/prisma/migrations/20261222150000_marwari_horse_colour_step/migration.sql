-- Equoria-rewjo (Q-DESK-682 B, Q-DESK-680, Q-DESK-760). Marwari horse: Dot's color audit (Gupta et al. phenotype study, FAO,
-- 50 breed-typical Marwari: 56% Bay, 18% Chestnut, 14% Grey, 12% pie/skewbald) shows Chestnut and Grey too common and Bay too rare
-- in the game (42% Chestnut base, 35% Grey; Bay family 52.2% before Grey). Pure-breed evidence only. One 5-point step each,
-- in the research's direction and never to a quoted number: E_Extension e/e 0.42 -> 0.37 with the freed 5 points to E/e
-- (0.38 -> 0.43, the Bay side; E/E 0.20 unchanged), and G_Gray g/g 0.65 -> 0.70 (G/g 0.28 -> 0.25, G/G 0.07 -> 0.05, Grey 35 -> 30).
-- Agouti, Roan (the lead is not settled), Cream, Dun, Tobiano, Frame, Sabino 1, white markings, modifiers, shades and the
-- derived appearance means do not move. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"E_Extension": {"e/e": 0.37, "E/e": 0.43, "E/E": 0.20}, "G_Gray": {"g/g": 0.70, "G/g": 0.25, "G/G": 0.05}}'::jsonb
)
WHERE "name" = 'Marwari horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
