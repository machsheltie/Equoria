-- Equoria-pkflz (Q-DESK-682 B). Arenberg-Nordkirchen starts a little more Bay and a little less Chestnut and Grey: the
-- German conservation society (GEH) names Bay and Dark Bay as the typical colors and describes Chestnut and Grey as less
-- frequent, so Chestnut and Grey each move one 5-point step down, never to a quoted number. E_Extension e/e 0.32 -> 0.27
-- (the 0.05 goes to E/e 0.42 -> 0.45 and E/E 0.26 -> 0.28, so the Bay and Black families both gain a little). G_Gray
-- 15% -> 10% (g/g 0.85 -> 0.90, G/g 0.13 -> 0.087, G/G 0.02 -> 0.013). Agouti, the derived mean, Dun, markings and every
-- other key are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"E_Extension": {"e/e": 0.27, "E/e": 0.45, "E/E": 0.28}, "G_Gray": {"g/g": 0.9, "G/g": 0.087, "G/G": 0.013}}'::jsonb
)
WHERE "name" = 'Arenberg-Nordkirchen'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
