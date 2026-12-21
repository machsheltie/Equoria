-- Equoria-9mc2v: Mangalarga Marchador, Dot's color audit, Q-DESK-681 A (a color known from a few registered horses is about 1 in 200 founders). Data only.
-- Rosilha is classic Roan: three Mangalarga Marchador roans were typed RN1 (MDPI Animals 15(12):1705, 2025, Tables 2-3). Seed: backend/data/breeds/Mangalarga Marchador.txt.
-- Rn_Roan: allowed pairs rn/rn -> rn/rn + Rn/rn; weights rn/rn 1.0 -> 0.995, Rn/rn 0.005. Only these two keys are written; no Rn/Rn founder.
-- Name-scoped and rerunnable. The paulista Mangalarga row and every other breed are not touched. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,Rn_Roan}',
    '["rn/rn","Rn/rn"]'::jsonb
  ),
  '{alleleWeights,Rn_Roan}',
  '{"rn/rn":0.995,"Rn/rn":0.005}'::jsonb
)
WHERE "name" = 'Mangalarga Marchador'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
