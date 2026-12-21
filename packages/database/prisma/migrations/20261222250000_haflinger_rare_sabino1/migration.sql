-- Equoria-5cv5r: Haflinger, Dot's color audit, Q-DESK-681 A (a gene known from a few registered horses is about 1 in 200 founders). Data only.
-- Druml et al. 2018 (PMC6001536, Tables 1 and 2) found Sabino 1 in 14 of 98 tested Haflingers, all chestnut and none classic sabino; a few known carriers, not a breed rate. Seed: backend/data/breeds/Haflinger.txt.
-- SB1_Sabino1: allowed pairs n/n -> n/n + SB1/n; weights n/n 1.0 -> 0.995, SB1/n 0.005. Only these two keys are written.
-- Name-scoped and rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,SB1_Sabino1}',
    '["n/n","SB1/n"]'::jsonb
  ),
  '{alleleWeights,SB1_Sabino1}',
  '{"n/n":0.995,"SB1/n":0.005}'::jsonb
)
WHERE "name" = 'Haflinger'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
