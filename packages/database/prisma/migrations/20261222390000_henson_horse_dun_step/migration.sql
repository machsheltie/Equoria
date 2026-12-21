-- Equoria-tq7xh (Q-DESK-682 B). Henson horse: the IFCE selection programme SIRE-2024-HEN (Institut francais du cheval et de
-- l'equitation) records 49-57 Henson births a year in 2017-2022 (p.8) and only 2-3 plain Bay (non-Dun) births a year, about 5%
-- (p.11), the programme goal being zero. The game rolled 65% Dun carriers and 35% non-Dun, so Dun takes one 5-point step toward
-- the research, never to a quoted number: D/D 0.25 -> 0.30 and nd2/nd2 0.15 -> 0.10 (Dun carriers 65% -> 70%, non-Dun 35% ->
-- 30%). D/nd1, D/nd2, nd1/nd1 and nd1/nd2 keep their weights; nd1 and nd2 are not Dun. Agouti, Extension, Cream, markings,
-- patterns, modifiers and shades do not move. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"D_Dun": {"D/D": 0.3, "D/nd1": 0.2, "D/nd2": 0.2, "nd1/nd1": 0.1, "nd1/nd2": 0.1, "nd2/nd2": 0.1}}'::jsonb
)
WHERE "name" = 'Henson horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
