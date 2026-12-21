-- Equoria-go6fy: Flemish colors, one 5-point step per colour in the direction the modern Vlaams Paard mother book shows
-- (Q-DESK-680: the breed stands for its home-country main studbook today; its breeding programme, paragraphs 3.1-3.2, describes a
-- light-maned Chestnut majority, while the seed was Roan-dominant). Q-DESK-682 B: direction only, never to a quoted number.
-- Chestnut rises 30 -> 35 percent (E_Extension e/e 0.30 -> 0.35, taken from E/e 0.45 -> 0.40; E/E 0.25 stays), and Roan carriers fall
-- 70 -> 65 percent (Rn_Roan rn/rn 0.30 -> 0.35, taken from Rn/rn 0.55 -> 0.50; Rn/Rn 0.15 stays). Grey (5 percent), Agouti, Dun, every
-- other locus, white marking, modifier, shade, rating and temperament do not move. alleleWeights.E_Extension and alleleWeights.Rn_Roan
-- only. Name-scoped and rerunnable: it sets absolute values. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.35,"E/e":0.40,"E/E":0.25},"Rn_Roan":{"rn/rn":0.35,"Rn/rn":0.50,"Rn/Rn":0.15}}'::jsonb
)
WHERE "name" = 'Flemish'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
