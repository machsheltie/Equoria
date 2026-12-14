-- Equoria-4dpfe: Catria per Dot's color audit (2026-12-11), checked against the cited evidence. Data only; no schema change.
--
-- One change: a true-Dun route. The published Equinbio field table lists 1 Grulla among 62 inspected Catria, so a
-- dun-colored Catria exists; it is admitted as D/nd1 at the rare default of 1 in 100 founders (Q-DESK-752), and the
-- non-dun pairs keep their relative odds and share the remaining 0.99. Bay/Chestnut/Black weights and leg white are
-- unchanged (no breed-wide rate is cited). The seed file is backend/data/breeds/Catria.txt.
--
-- Narrow on purpose: only the D_Dun keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the
-- same values. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,D_Dun}',
    '["D/nd1","nd1/nd1","nd1/nd2","nd2/nd2"]'::jsonb
  ),
  '{alleleWeights,D_Dun}',
  '{"D/nd1":0.01,"nd1/nd1":0.099,"nd1/nd2":0.1485,"nd2/nd2":0.7425}'::jsonb
)
WHERE "name" = 'Catria';

COMMIT;
