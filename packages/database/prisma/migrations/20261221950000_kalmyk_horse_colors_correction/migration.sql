-- Equoria-ek40d: Kalmyk horse colors, one 5-point step toward the Kalmykia studbook (VNIIK results report, Table 40, p.175: n = 3769
-- breeding stock of the 8 Kalmykia studbook farms after 2015: bay 56.3, chestnut 19.1, black 15.9, grey 6.3 percent). Q-DESK-682 B: only in
-- the direction the research shows. Data only. alleleWeights only: E_Extension e/e 0.35 -> 0.30, E/e 0.42 -> 0.45, E/E 0.23 -> 0.25 (chestnut 35 -> 30);
-- A_Agouti a/a 0.30 -> 0.25 with A/a 0.36, A/A 0.192, A/At 0.096, At/At 0.012, At/a 0.09 (black 19.5 -> 17.5, bay family 45.5 -> 52.5).
-- No allowed pair, marking, modifier, shade, rating or temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing
-- horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.30,"E/e":0.45,"E/E":0.25},"A_Agouti":{"a/a":0.25,"A/a":0.36,"A/A":0.192,"A/At":0.096,"At/At":0.012,"At/a":0.09}}'::jsonb
)
WHERE "name" = 'Kalmyk horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
