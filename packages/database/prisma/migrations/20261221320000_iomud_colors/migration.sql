-- Equoria-w8kq6: Iomud, Dot's color audit and Q-DESK-682 B (one 5-point step per color, never a quoted number).
-- Data only; no schema change. Seed: backend/data/breeds/Iomud.txt.
--
-- E_Extension e/e 0.30 -> 0.35 (E/e 0.39, E/E 0.26). A_Agouti a/a 0.30 -> 0.323077 (A/a 0.324923, A/A 0.173292, A/At 0.086646,
-- At/At 0.010831, At/a 0.081231), which keeps Black at 21 percent before Grey and the Q-DESK-672 seal brown split. Narrow on purpose:
-- only these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.35,"E/e":0.39,"E/E":0.26}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.323077,"A/a":0.324923,"A/A":0.173292,"A/At":0.086646,"At/At":0.010831,"At/a":0.081231}'::jsonb
)
WHERE "name" = 'Iomud'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
