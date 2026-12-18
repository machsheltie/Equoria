-- Equoria-iuxp5: Estonian Draft colors, one 5-point step toward the Estonian Agriculture and Food Board population figures
-- (about 58 percent Chestnut, 36 percent Bay, 4 percent Roan, 2 percent Black; no cohort year or denominator given).
-- Q-DESK-682 B: only in the direction the evidence shows, never to a quoted number. Chestnut e/e 0.45 -> 0.50 (E/e 0.38 -> 0.345, E/E 0.17 -> 0.155, carved in proportion);
-- Black falls 13.75 -> 8.75 percent (a/a 0.25 -> 0.175); the Bay family stays 41.25 percent (the other A_Agouti genotypes scaled together by 1.1, so the A/a and At/a
-- split stays 0.8/0.2, Q-DESK-672); classic Roan 8 -> 3 percent (Rn/rn 0.08 -> 0.03). alleleWeights only: no allowed pair, Dun, marking, modifier, shade, rating or
-- temperament moves (the white markings step is Equoria-lzvoh). Name-scoped and rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.5,"E/e":0.345,"E/E":0.155},"A_Agouti":{"a/a":0.175,"A/a":0.396,"A/A":0.2112,"A/At":0.1056,"At/At":0.0132,"At/a":0.099},"Rn_Roan":{"rn/rn":0.97,"Rn/rn":0.03}}'::jsonb
)
WHERE "name" = 'Estonian Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
