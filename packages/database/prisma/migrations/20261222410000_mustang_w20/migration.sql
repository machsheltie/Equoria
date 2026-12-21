-- Equoria-u3dwe (Q-DESK-681 A, Q-DESK-534). Mustang: W20 (adds face and leg white only; the horse keeps its own colour) is known from
-- 14 of 44 Mustang-labelled horses in Avila et al. 2022 (Table 2). Presence evidence only (the sample is coat-test submissions, so
-- its 0.20 frequency is not used): a one-copy founder roll of about 1 in 200 (W20/w 0.005; w/w 0.995). Writes allowedAlleles
-- W_DominantWhite and alleleWeights W_DominantWhite only; Champagne, Pearl and every other key, marking, modifier, shade, rating and
-- temperament stay. Name-scoped, absolute values, rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    ("breedGeneticProfile" -> 'alleleWeights') || '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb
  ),
  '{allowedAlleles}',
  ("breedGeneticProfile" -> 'allowedAlleles') || '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb
)
WHERE "name" = 'Mustang'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
