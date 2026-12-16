-- Equoria-wif2f: Miyako horse, Dot's color audit, Q-DESK-682 B (one 5-point step, never a quoted number). Data only.
-- Masuda 2026 typed 46 Miyako horses: 14 nd1/nd1, 23 nd1/nd2, 9 nd2/nd2, no D. nd1 is not dun. Seed: backend/data/breeds/Miyako horse.txt.
-- D_Dun: allowed pairs nd2/nd2 -> nd1/nd2 + nd2/nd2; weights nd2/nd2 1.0 -> 0.95, nd1/nd2 0.05. Only these two keys are written.
-- Name-scoped and rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,D_Dun}',
    '["nd1/nd2","nd2/nd2"]'::jsonb
  ),
  '{alleleWeights,D_Dun}',
  '{"nd1/nd2":0.05,"nd2/nd2":0.95}'::jsonb
)
WHERE "name" = 'Miyako horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
