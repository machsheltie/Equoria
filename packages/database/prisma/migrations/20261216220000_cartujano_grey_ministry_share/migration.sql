-- Equoria-8righ: Cartujano per Dot's color audit (2026-12-11), checked against the cited evidence. Data only; no schema change.
--
-- One change: Grey. The Spanish Ministry's 2022 breed catalog (Estirpe Cartujana) reports 81.56% Grey among Carthusian PRE
-- horses; the seed's 70% underweighted it. Grey is now g/g 0.1844, G/g 0.5826, G/G 0.233 (the one-copy to two-copy ratio of
-- 5 : 2 is kept). Bay/Seal Brown/Chestnut/Black weights, Cream and Pearl are unchanged (no figures or panel are cited).
-- The seed file is backend/data/breeds/Cartujano.txt.
--
-- Narrow on purpose: only the G_Gray weights are written (jsonb_set). Name-scoped and rerunnable: a second run sets the
-- same values. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights,G_Gray}',
  '{"g/g":0.1844,"G/g":0.5826,"G/G":0.233}'::jsonb
)
WHERE "name" = 'Cartujano';

COMMIT;
