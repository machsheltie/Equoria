-- Equoria-3i8kk: Tori horse, Dot's color audit (Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Data only. Seed: backend/data/breeds/Tori horse.txt.
-- E_Extension: chestnut one 5-point step, e/e 0.55 -> 0.60, E/e 0.32 -> 0.29, E/E 0.13 -> 0.11 (Sild, Varv, Viinalass 2012: 35 of 45 typed Tori were e/e).
-- SW_SplashWhite: n/n -> n/n + SW1/n; weights n/n 1 -> 0.995, SW1/n 0.005 (OMIA 000214-9796 lists Tori, Hauswirth 2012; a known gene with no breed-wide rate).
-- booleanModifiersPrevalence.rabicano 0.04 -> 0 (no pure-breed evidence). Sooty, pangare and flaxen are untouched; no Grey.
-- Only these four keys are written (absolute values), so the file is rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{alleleWeights,E_Extension}',
        '{"e/e":0.6,"E/e":0.29,"E/E":0.11}'::jsonb
      ),
      '{allowedAlleles,SW_SplashWhite}',
      '["n/n","SW1/n"]'::jsonb
    ),
    '{alleleWeights,SW_SplashWhite}',
    '{"n/n":0.995,"SW1/n":0.005}'::jsonb
  ),
  '{booleanModifiersPrevalence,rabicano}',
  '0'::jsonb
)
WHERE "name" = 'Tori horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object';

COMMIT;
