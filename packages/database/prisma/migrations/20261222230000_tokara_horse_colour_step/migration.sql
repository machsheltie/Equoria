-- Equoria-f2gm0: Tokara horse colors, one 5-point step per colour in the direction the Hayashida and Yamauchi 1955 description shows
-- (43 horses of 1953, almost all dark; black-bay and some dark chestnut in the Japanese native horse report).
-- Q-DESK-682 B: never to a quoted number. Black falls 38.25 -> 33.25 percent (a/a 0.45 -> 0.3912); the Bay family, which receives the freed
-- share, rises 46.75 -> 51.75 percent (the other A_Agouti genotypes scaled together by 0.6088/0.55 and rounded to four places);
-- Chestnut stays 15 percent (E_Extension untouched). Roan 3 percent is unchanged and undecided. alleleWeights.A_Agouti only: no allowed pair,
-- marking, modifier, shade, rating or temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses
-- keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"A_Agouti":{"a/a":0.3912,"A/a":0.3986,"A/A":0.0708,"A/At":0.0354,"At/At":0.0044,"At/a":0.0996}}'::jsonb
)
WHERE "name" = 'Tokara horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
