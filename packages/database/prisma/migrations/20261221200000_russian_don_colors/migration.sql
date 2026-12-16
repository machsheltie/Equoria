-- Equoria-v5m87: Russian Don, Dot's color audit and Q-DESK-682 B (one 5-point step per color, never a quoted number).
-- Data only; no schema change. Seed: backend/data/breeds/Russian Don.txt.
--
-- E_Extension e/e 0.55 -> 0.60 (E/e 0.31, E/E 0.09). A_Agouti a/a 0.20 -> 0.225 (A/a 0.3875, A/A 0.186, A/At 0.093,
-- At/At 0.011625, At/a 0.096875), which keeps Black at 9 percent and the Q-DESK-672 seal brown split. Narrow on purpose: only
-- these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.6,"E/e":0.31,"E/E":0.09}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.225,"A/a":0.3875,"A/A":0.186,"A/At":0.093,"At/At":0.011625,"At/a":0.096875}'::jsonb
)
WHERE "name" = 'Russian Don'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
