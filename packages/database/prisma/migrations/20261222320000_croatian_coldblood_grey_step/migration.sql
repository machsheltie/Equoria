-- Equoria-gmou6: Croatian Coldblood Grey (G_Gray), one 5-point step in the direction the counted home studbook shows.
-- Evidence: Cacic, Stocarstvo 65 (2011) 45-54, Grafikon 4: 2008 studbook, n=5202 registered mares, grey types (sivac, tamni, dorati, alat sivac) 10.9 percent.
-- Q-DESK-682: never to a quoted number. Grey carriers (G/g) rise 0.05 -> 0.10; non-grey g/g falls 0.95 -> 0.90.
-- alleleWeights.G_Gray only: no allowed pair, marking, modifier, shade, rating or temperament moves. Name-scoped and rerunnable.
-- No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"G_Gray":{"g/g":0.90,"G/g":0.10}}'::jsonb
)
WHERE "name" = 'Croatian Coldblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
