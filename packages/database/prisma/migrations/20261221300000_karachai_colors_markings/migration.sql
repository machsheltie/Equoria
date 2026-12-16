-- Equoria-ivd3x: Karachai horse, Dot's color audit, Q-DESK-682 B (one 5-point step per color, never a quoted number) and
-- Q-DESK-783 A (white markings one small step lower). Data only; no schema change. Seed: backend/data/breeds/Karachai horse.txt.
--
-- The 2010 state studbook (106 stallions, 890 mares) shows Chestnut about 0.9 percent and Grey about 0.5 percent, so Chestnut
-- falls one step and Grey falls one step; the freed points go to the Bay and Seal Brown family that the studbook shows is
-- more common. E_Extension e/e 0.20 -> 0.15 (E/e 0.42, E/E 0.43). A_Agouti a/a 0.48 -> 0.45 (A/a 0.296, A/A 0.1152, A/At 0.0576,
-- At/At 0.0072, At/a 0.074), which keeps Black near 38 percent and the 0.8/0.2 and 0.64/0.32/0.04 seal brown splits. G_Gray
-- G/g 0.06 -> 0.01. Face white: none 0.50 -> 0.55, star 0.24 -> 0.19; per-leg chance 0.25 -> 0.20 (leg types unchanged).
-- Narrow on purpose: only these keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same values.
-- No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{alleleWeights,E_Extension}',
        '{"e/e":0.15,"E/e":0.42,"E/E":0.43}'::jsonb
      ),
      '{alleleWeights,A_Agouti}',
      '{"a/a":0.45,"A/a":0.296,"A/A":0.1152,"A/At":0.0576,"At/At":0.0072,"At/a":0.074}'::jsonb
    ),
    '{alleleWeights,G_Gray}',
    '{"g/g":0.99,"G/g":0.01}'::jsonb
  ),
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.55, "star": 0.19, "strip": 0.12, "blaze": 0.06, "snip": 0.08},
    "legsGeneralProbability": 0.2
  }'::jsonb
)
WHERE "name" = 'Karachai horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
