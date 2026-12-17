-- Equoria-t2dff: Trakehner, Dot's color audit, Q-DESK-681 A and Q-DESK-665 A (Splash White 1 is known in typed Trakehners, no breed-wide rate: about 1 in 200 founders). Data only.
-- Hauswirth et al. 2012 Table 2 and OMIA 000214. Seed: backend/data/breeds/Trakehner.txt.
-- SW_SplashWhite: allowed pairs n/n -> n/n + SW1/n; weights n/n 1 -> 0.995, SW1/n 0.005. Only these two keys are written.
-- Name-scoped and rerunnable. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,SW_SplashWhite}',
    '["n/n","SW1/n"]'::jsonb
  ),
  '{alleleWeights,SW_SplashWhite}',
  '{"n/n":0.995,"SW1/n":0.005}'::jsonb
)
WHERE "name" = 'Trakehner'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
