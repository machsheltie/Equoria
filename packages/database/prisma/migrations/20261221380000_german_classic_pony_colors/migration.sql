-- Equoria-ze33x: German Classic Pony, Dot's color audit, Q-DESK-681 A (a color known from a few registered horses is about 1 in 200 founders). Data only.
-- German FN names the breed among those where Silver is more common; Silver Bay (N/Z) ponies are recorded at the Clus stud. Seed: backend/data/breeds/German Classic Pony.txt.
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
WHERE "name" = 'German Classic Pony'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
