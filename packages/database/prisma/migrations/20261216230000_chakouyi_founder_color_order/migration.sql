-- Equoria-axr9z: Chakouyi per Dot's color audit (2026-12-11), checked against the cited evidence. Data only; no schema change.
--
-- One change: founder color mix, one small step of 5 percentage points per family in the direction of the Tianzhu county gazetteer
-- (direction evidence only; owner ruling Q-DESK-682 B, never to a quoted number): Grey G/g 0.10 -> 0.15; e/e 0.25 -> 0.2059 with E/e and E/E
-- keeping their 3:2 ratio (0.4765, 0.3176). Bay family and Black keep their shares. Agouti weights, markings, modifiers and every other locus are
-- unchanged. The seed file is backend/data/breeds/Chakouyi.txt.
--
-- Narrow on purpose: only the E_Extension and G_Gray weight keys are written (jsonb_set). Name-scoped and rerunnable: a second
-- run sets the same values. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.2059,"E/e":0.4765,"E/E":0.3176}'::jsonb
  ),
  '{alleleWeights,G_Gray}',
  '{"g/g":0.85,"G/g":0.15}'::jsonb
)
WHERE "name" = 'Chakouyi';

COMMIT;
