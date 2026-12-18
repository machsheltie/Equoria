-- Equoria-kiugl: Russian Heavy Draft colors, one 5-point step in the direction of the Russian breeding institute description
-- (mostly Chestnut; Bay, Bay Roan, Red Roan and Brown less often; Black occasionally; no counts).
-- Q-DESK-682 B: only in the direction the evidence shows, never to a quoted number. Chestnut e/e 0.50 -> 0.55 (E/e 0.38 -> 0.342, E/E 0.12 -> 0.108, carved in proportion);
-- Black falls 12.5 -> 7.5 percent (a/a 0.25 -> 0.16667); the Bay family stays 37.5 percent (the other A_Agouti genotypes scaled together by 1.11111, so the A/a and At/a
-- split stays 0.8/0.2, Q-DESK-672); classic Roan 35 -> 30 percent (Rn/rn 0.35 -> 0.30). alleleWeights only: no allowed pair, Dun, marking, modifier, shade, rating or
-- temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.55,"E/e":0.342,"E/E":0.108},"A_Agouti":{"a/a":0.16667,"A/a":0.44444,"A/A":0.17778,"A/At":0.08889,"At/At":0.01111,"At/a":0.11111},"Rn_Roan":{"rn/rn":0.7,"Rn/rn":0.3}}'::jsonb
)
WHERE "name" = 'Russian Heavy Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
