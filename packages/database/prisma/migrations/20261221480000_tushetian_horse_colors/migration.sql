-- Equoria-q0ic2: Tushetian horse, Dot's color audit and Q-DESK-682 B (one 5-point step per family, never a quoted number).
-- Data only; no schema change. Seed: backend/data/breeds/Tushetian horse.txt.
--
-- The Basiladze Georgian genetic-resource survey describes the Tushetian as mostly Bay (85 percent, no denominator), far above
-- our 56.25 percent Bay family before Grey, so the Bay family rises one step to 61.25 and Chestnut and Black give it up
-- 2.5 points each. E_Extension e/e 0.25 -> 0.225 (E/e 0.475, E/E 0.30): Chestnut 25 -> 22.5 percent before Grey.
-- A_Agouti a/a 0.25 -> 0.209677 (A/a 0.421506, A/A 0.168602, A/At 0.084301, At/At 0.010538, At/a 0.105376): Black 18.75 -> 16.25,
-- Bay family 0.775 x 0.790323 = 61.25, with the old Seal Brown split inside the Bay family kept. Grey, Tobiano, Leopard, Pattern,
-- markings and shade weights are unchanged.
-- Narrow on purpose: only these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same
-- values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.225,"E/e":0.475,"E/E":0.3}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.209677,"A/a":0.421506,"A/A":0.168602,"A/At":0.084301,"At/At":0.010538,"At/a":0.105376}'::jsonb
)
WHERE "name" = 'Tushetian horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
