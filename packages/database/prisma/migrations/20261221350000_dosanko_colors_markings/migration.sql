-- Equoria-xk48m: Dosanko, Dot's color audit, Q-DESK-682 B (one 5-point step per color, never a quoted number), Q-DESK-681 A
-- (a color seen in a few registered horses is about 1 in 200 founders) and Q-DESK-783 A (white markings one small step lower).
-- Data only; no schema change. Seed: backend/data/breeds/Dosanko.txt.
--
-- Japan Equine Affairs Association registrations 2009-13 (n=770) show Roan 47.5%, Palomino 16.1%, Buckskin 12.3%, double dilute
-- 6.4% and Grey 2.7%, and exclude discrete face and leg white from purebred registration. Rn_Roan Rn/rn 0.22 -> 0.27 (rn/rn
-- 0.73); Cr_Cream gains n/Cr (n/n 0.95, n/Cr 0.05), allowed alleles n/n and n/Cr only (no double Cream); G_Gray gains G/g
-- (g/g 0.995, G/g 0.005, about 1 in 200). Face white: none 0.55 -> 0.60, star 0.20 -> 0.15; per-leg chance 0.25 -> 0.20 (leg
-- types unchanged). Narrow on purpose: only these keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets
-- the same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              "breedGeneticProfile",
              '{allowedAlleles,Cr_Cream}',
              '["n/n","n/Cr"]'::jsonb
            ),
            '{allowedAlleles,G_Gray}',
            '["g/g","G/g"]'::jsonb
          ),
          '{alleleWeights,Cr_Cream}',
          '{"n/n":0.95,"n/Cr":0.05}'::jsonb
        ),
        '{alleleWeights,G_Gray}',
        '{"g/g":0.995,"G/g":0.005}'::jsonb
      ),
      '{alleleWeights,Rn_Roan}',
      '{"rn/rn":0.73,"Rn/rn":0.27}'::jsonb
    ),
    '{markingBias,face}',
    '{"none":0.6,"star":0.15,"strip":0.12,"blaze":0.05,"snip":0.08}'::jsonb
  ),
  '{markingBias,legsGeneralProbability}',
  '0.2'::jsonb
)
WHERE "name" = 'Dosanko'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object';

COMMIT;
