-- Equoria-9vlnn: Galiceno, Dot's color audit, Q-DESK-681 A (a color known from a few registered horses, gene known, is about 1 in 200 founders). Data only.
-- Registry color records: Bay Roan NiNa, dark Buckskin Windfire, Red and Blue Roan. Seed: backend/data/breeds/Galiceno.txt.
-- Cr_Cream: allowed pairs n/n -> n/n + n/Cr; weights n/n 1 -> 0.995, n/Cr 0.005.
-- Rn_Roan: allowed pairs rn/rn -> rn/rn + Rn/rn; weights rn/rn 1 -> 0.995, Rn/rn 0.005. Only these four keys are written.
-- Name-scoped and rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{allowedAlleles,Cr_Cream}',
        '["n/n","n/Cr"]'::jsonb
      ),
      '{alleleWeights,Cr_Cream}',
      '{"n/n":0.995,"n/Cr":0.005}'::jsonb
    ),
    '{allowedAlleles,Rn_Roan}',
    '["rn/rn","Rn/rn"]'::jsonb
  ),
  '{alleleWeights,Rn_Roan}',
  '{"rn/rn":0.995,"Rn/rn":0.005}'::jsonb
)
WHERE "name" = 'Galiceno'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
