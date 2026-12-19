-- Equoria-b45iw: Swedish Ardennes, Dot's color audit, Q-DESK-681 A (a color known from a few registered horses is about 1 in 200 founders). Data only.
-- The Swedish Ardennes origin programme (section 10.1) recognizes Silver Bay and Silver Black; Brunberg et al. 2006 (PMC1617113, Table 1) found one PMEL-positive Ardenne. Seed: backend/data/breeds/Swedish Ardennes.txt.
-- Z_Silver: allowed pairs n/n -> n/n + Z/n; weights n/n 1.0 -> 0.995, Z/n 0.005. Only these two keys are written.
-- Name-scoped and rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,Z_Silver}',
    '["n/n","Z/n"]'::jsonb
  ),
  '{alleleWeights,Z_Silver}',
  '{"n/n":0.995,"Z/n":0.005}'::jsonb
)
WHERE "name" = 'Swedish Ardennes'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
