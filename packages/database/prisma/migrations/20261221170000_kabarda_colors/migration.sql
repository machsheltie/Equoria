-- Equoria-mk5lx: Kabarda (Kabardin), Dot's color audit and Q-DESK-682 B (one 5-point step per color, never a quoted number).
-- Data only; no schema change. Seed: backend/data/breeds/Kabarda (Kabardin).txt.
--
-- E_Extension e/e 0.20 -> 0.15 (E/e 0.45, E/E 0.40). A_Agouti a/a 0.45 -> 0.365 (A/a 0.324, A/A 0.1472, A/At 0.0736,
-- At/At 0.0092, At/a 0.081), which keeps the Q-DESK-672 seal brown split. Narrow on purpose: only these two keys are written
-- (jsonb_set). Name-scoped and rerunnable: a second run sets the same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.15,"E/e":0.45,"E/E":0.4}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.365,"A/a":0.324,"A/A":0.1472,"A/At":0.0736,"At/At":0.0092,"At/a":0.081}'::jsonb
)
WHERE "name" = 'Kabarda (Kabardin)'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
