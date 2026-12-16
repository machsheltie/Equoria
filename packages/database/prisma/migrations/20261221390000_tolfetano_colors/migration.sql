-- Equoria-3rpss: Tolfetano, Dot's color audit and Q-DESK-682 B (one 5-point step per color, never a quoted number).
-- Data only; no schema change. Seed: backend/data/breeds/Tolfetano.txt.
--
-- ANAREAI's characterized cohort (n=42) is mostly Black, far above our 21 percent before Grey, so Black rises one step and
-- Chestnut (the family the evidence does not support as common) gives it up. E_Extension e/e 0.30 -> 0.25 (E/e 0.45, E/E 0.30).
-- A_Agouti a/a 0.30 -> 0.346667 (A/a 0.336, A/A 0.149333, A/At 0.074667, At/At 0.009333, At/a 0.084): Black 21 -> 26 percent
-- before Grey (0.75 x 0.346667), Chestnut 30 -> 25, the Bay family stays 49 and the Seal Brown split of Q-DESK-672 is kept.
-- Narrow on purpose: only these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same
-- values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.25,"E/e":0.45,"E/E":0.3}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.346667,"A/a":0.336,"A/A":0.149333,"A/At":0.074667,"At/At":0.009333,"At/a":0.084}'::jsonb
)
WHERE "name" = 'Tolfetano'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
