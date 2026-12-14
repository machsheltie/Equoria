-- Equoria-axr9z: Chakouyi per Dot's color audit (2026-12-11), checked against the cited evidence. Data only; no schema change.
--
-- One change: founder color order per the Tianzhu county gazetteer (Bay, then Grey, then Black, then Chestnut). The same four
-- shares are reassigned, no figures published: Grey G/g 0.10 -> 0.225; e/e 0.25 -> 0.13 with E/e and E/E keeping their 3:2 ratio.
-- Agouti weights, markings, modifiers and every other locus are unchanged. The seed file is backend/data/breeds/Chakouyi.txt.
--
-- Narrow on purpose: only the E_Extension and G_Gray weight keys are written (jsonb_set). Name-scoped and rerunnable: a second
-- run sets the same values. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.13,"E/e":0.522,"E/E":0.348}'::jsonb
  ),
  '{alleleWeights,G_Gray}',
  '{"g/g":0.775,"G/g":0.225}'::jsonb
)
WHERE "name" = 'Chakouyi';

COMMIT;
