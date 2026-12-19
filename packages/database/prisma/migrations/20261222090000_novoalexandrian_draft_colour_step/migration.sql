-- Equoria-yvlru: Novoalexandrian Draft colors, one 5-point step per colour in the direction the Ukrainian state stud description shows
-- (Chestnut, red roaning and Chestnut with scattered white hairs predominant; Bay and Black rare; no percentages published).
-- Q-DESK-682 B: never to a quoted number. Chestnut e/e 0.5 -> 0.55 (E/e 0.35 -> 0.315, E/E 0.15 -> 0.135, carved in proportion);
-- Black falls 15 -> 10 percent (a/a 0.30 -> 0.2222); the Bay family stays 35 percent (the other A_Agouti genotypes scaled together
-- by 10/9 and rounded to four places, so the Seal Brown share of the Bay family stays as it was). alleleWeights only: no allowed pair, Roan,
-- Grey, Dun, marking, modifier, shade, rating or temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses
-- keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.55,"E/e":0.315,"E/E":0.135},"A_Agouti":{"a/a":0.2222,"A/a":0.4,"A/A":0.1778,"A/At":0.0889,"At/At":0.0111,"At/a":0.1}}'::jsonb
)
WHERE "name" = 'Novoalexandrian Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
