-- Equoria-9qwmm: Orlov-Rostopchin hidden Chestnut carriers, Q-DESK-682 B (one 5-point step). Data only; no schema change.
-- Seed: backend/data/breeds/Orlov-Rostopchin.txt.
--
-- Nikolaeva et al., Genetika 59(9) 2023, Table 5 (Russian Riding Horse: EE 61.5 percent, Ee 38.5 percent, ee none; a small
-- sample) shows Chestnut carriers. E_Extension allows E/e and weights E/E 1.0 -> 0.95, E/e 0.05. No e/e founder, so no starter
-- horse is a visible Chestnut and no visible color moves; two carriers can foal one.
-- Narrow on purpose: only the two E_Extension keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the
-- same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,E_Extension}',
    '["E/E","E/e"]'::jsonb
  ),
  '{alleleWeights,E_Extension}',
  '{"E/E":0.95,"E/e":0.05}'::jsonb
)
WHERE "name" = 'Orlov-Rostopchin'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
