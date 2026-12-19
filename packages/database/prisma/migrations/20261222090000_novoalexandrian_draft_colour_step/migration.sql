-- Equoria-yvlru: Novoalexandrian Draft colors, 5-point steps in the direction the Ukrainian state stud description shows
-- (Chestnut, red roaning and Chestnut with scattered white hairs predominant; Bay and Black rare; no percentages published).
-- Q-DESK-682 B: never to a quoted number. Chestnut e/e 0.5 -> 0.6 (E/e 0.35 -> 0.28, E/E 0.15 -> 0.12, carved in proportion);
-- Black falls 15 -> 10 percent (a/a 0.30 -> 0.25); the Bay family falls 35 -> 30 percent (the other A_Agouti genotypes scaled together
-- by 15/14 and rounded to four places, so the Seal Brown share of the Bay family stays as it was). alleleWeights only: no allowed pair, Roan,
-- Grey, Dun, marking, modifier, shade, rating or temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses
-- keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.6,"E/e":0.28,"E/E":0.12},"A_Agouti":{"a/a":0.25,"A/a":0.3857,"A/A":0.1714,"A/At":0.0858,"At/At":0.0107,"At/a":0.0964}}'::jsonb
)
WHERE "name" = 'Novoalexandrian Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
