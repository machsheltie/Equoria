-- Equoria-ans1c round 2: Percheron Bay family one 5-point step toward Black (Q-DESK-682 B; the French SHPF / IFCE book admits only grey and black,
-- Q-DESK-680 A). alleleWeights.A_Agouti: a/a 0.55 -> 0.60, and the A_ group A/A 0.096 -> 0.064, A/At 0.048 -> 0.032, At/At 0.006 -> 0.004 (0.15 -> 0.10,
-- still split 0.64/0.32/0.04 as the Q-DESK-672 seal brown ruling requires); A/a 0.24 and At/a 0.06 (the 0.8/0.2 split) stay. Of the whole breed:
-- Bay 15.36 -> 13.44, Black 22 -> 24, Seal Brown 2.64 -> 2.56. Bay is stepped, not removed: every Agouti pair stays an allowed pair.
-- alleleWeights.A_Agouti only: no allowed pair, Extension, Grey, marking, modifier, shade, rating or temperament moves. Name-scoped and
-- rerunnable. No horses row is touched, so existing horses keep their genes.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights')
    || '{"A_Agouti":{"a/a":0.6,"A/a":0.24,"A/A":0.064,"A/At":0.032,"At/At":0.004,"At/a":0.06}}'::jsonb
)
WHERE "name" = 'Percheron'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
