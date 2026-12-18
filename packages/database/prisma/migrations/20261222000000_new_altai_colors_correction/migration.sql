-- Equoria-h1mr3: New Altai colors, one 5-point step toward Kalinkova & Dubrovin 2026 (Bulletin of KSAU, doi 10.36718/1819-4036-2026-5-115-123;
-- Extension and Agouti typed in 80 Novo-Altai breeding-farm horses: Bay-associated base 47.5 percent, e/e 37.5 percent, Black-associated 15 percent).
-- Q-DESK-682 B: only in the direction the research shows, never to a quoted number. Chestnut e/e 0.25 -> 0.30 (E/e 0.45 -> 0.42, E/E 0.30 -> 0.28, carved in proportion);
-- the Bay family falls 56.25 -> 51.247 percent. Black stays where it was (18.75 -> 18.753 percent): a/a 0.25 -> 0.2679, and the other A_Agouti genotypes are
-- scaled together so the ruled 0.8/0.2 split of A/a and At/a (Q-DESK-672) holds. alleleWeights only: no allowed pair, Grey, Dun, Roan, marking, modifier,
-- shade, rating or temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.3,"E/e":0.42,"E/E":0.28},"A_Agouti":{"a/a":0.2679,"A/a":0.3514,"A/A":0.1874,"A/At":0.0937,"At/At":0.0117,"At/a":0.0879}}'::jsonb
)
WHERE "name" = 'New Altai'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
