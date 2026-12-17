-- Equoria-co79r: Zweibrücker, Dot's color audit, Q-DESK-681 A (a color known from one registered horse, gene known, is about 1 in 200 founders). Data only.
-- The 1995 Palomino Mascarpone GF (DE351510087795) in the Anglo-European studbook pedigree. Seed: backend/data/breeds/Zweibrücker.txt.
-- Cr_Cream: allowed pairs n/n -> n/n + n/Cr; weights n/n 1 -> 0.995, n/Cr 0.005. Only these two keys are written.
-- Name-scoped and rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,Cr_Cream}',
    '["n/n","n/Cr"]'::jsonb
  ),
  '{alleleWeights,Cr_Cream}',
  '{"n/n":0.995,"n/Cr":0.005}'::jsonb
)
WHERE "name" = 'Zweibrücker'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
