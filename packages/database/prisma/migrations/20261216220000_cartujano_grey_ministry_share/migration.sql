-- Equoria-8righ: Cartujano per Dot's color audit (2026-12-11), checked against the cited evidence. Data only; no schema change.
--
-- One change: Grey, one fixed 5-point step (Q-DESK-682 B: move only in the direction the research shows, in small fixed steps,
-- never to a quoted number). The Spanish Ministry's 2022 breed catalog (Estirpe Cartujana) reports 81.56% Grey among Carthusian PRE
-- horses; that is direction evidence only. The seed's 70% moves to 75%: g/g 0.25, G/g 0.5357, G/G 0.2143 (the one-copy to two-copy
-- ratio of 5 : 2 is kept). Bay/Seal Brown/Chestnut/Black weights, Cream and Pearl are unchanged (no figures or panel are cited).
-- The seed file is backend/data/breeds/Cartujano.txt.
--
-- Narrow on purpose: only the G_Gray weights are written (jsonb_set). Name-scoped and rerunnable: a second run sets the
-- same values. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights,G_Gray}',
  '{"g/g":0.25,"G/g":0.5357,"G/G":0.2143}'::jsonb
)
WHERE "name" = 'Cartujano';

COMMIT;
