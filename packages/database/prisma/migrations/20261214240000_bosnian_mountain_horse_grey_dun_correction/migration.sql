-- Equoria-6q7fq: correct the Bosnian Mountain Horse per Dot's color audit (2026-12-11). Data only; no schema change.
--
-- Grey is removed (G_Gray fixed at g/g; both breed standards contradict the old 26% Grey) and the true-Dun route is
-- restored: D/nd2 added at 0.13, D/nd1 set to 0.02, the non-dun pairs share the remaining 0.85. The seed file is
-- backend/data/breeds/Bosnian Mountain Horse.txt.
--
-- Narrow on purpose: only the G_Gray and D_Dun keys are written (jsonb_set), so the seal-brown result of
-- 20261214100000 (A_Agouti At pairs, Seal Brown shades, bayBlackDistribution) is never touched.
-- Name-scoped and rerunnable: a second run sets the same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{allowedAlleles,G_Gray}',
        '["g/g"]'::jsonb
      ),
      '{alleleWeights,G_Gray}',
      '{"g/g":1.0}'::jsonb
    ),
    '{allowedAlleles,D_Dun}',
    '["D/nd1","D/nd2","nd1/nd1","nd1/nd2","nd2/nd2"]'::jsonb
  ),
  '{alleleWeights,D_Dun}',
  '{"D/nd1":0.02,"D/nd2":0.13,"nd1/nd1":0.09,"nd1/nd2":0.13,"nd2/nd2":0.63}'::jsonb
)
WHERE "name" = 'Bosnian Mountain Horse';

COMMIT;
