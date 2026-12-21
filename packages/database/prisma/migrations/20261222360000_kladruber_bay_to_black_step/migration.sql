-- Equoria-ifax2: Kladruber Bay family one 5-point step toward Black (Q-DESK-682 B; purebred national studbook, Q-DESK-680 A, Q-DESK-760;
-- 2022 national stud: 608 registered breeding adults, every one grey or black, 0 bay). alleleWeights.A_Agouti: a/a 0.70 -> 0.75 and the other
-- five weights scaled by 0.25/0.30 (A/a 0.16 -> 0.133334, A/A 0.064 -> 0.053333, A/At 0.032 -> 0.026667, At/At 0.004 -> 0.003333,
-- At/a 0.04 -> 0.033333), so A/a : At/a stays 0.8 : 0.2 and A/A : A/At : At/At stays 0.64 : 0.32 : 0.04 (Q-DESK-672). Of the whole breed:
-- Bay family 14.70 -> 12.25, Black 34.30 -> 36.75. alleleWeights.A_Agouti only: no allowed pair, Extension, Grey, marking, modifier, shade,
-- rating or temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses keep their genes.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights')
    || '{"A_Agouti":{"a/a":0.75,"A/a":0.133334,"A/A":0.053333,"A/At":0.026667,"At/At":0.003333,"At/a":0.033333}}'::jsonb
)
WHERE "name" = 'Kladruber'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
