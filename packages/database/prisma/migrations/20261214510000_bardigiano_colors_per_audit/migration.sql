-- Equoria-9f1hr: correct the Bardigiano's colors per Dot's color audit. Data only; no schema change.
--
-- Chestnut (e/e) and the light Bay shade are removed; face white is none, star or strip only; leg
-- white is a coronet or a pastern on at most one leg. The same values are in
-- backend/data/breeds/Bardigiano.txt (one breed data set). Only these four keys of the Bardigiano
-- profile are replaced; every other key is left as it is, so a hand-edited row keeps its edits.
-- A row that already holds the seed values is skipped, so running it again changes nothing; a
-- database with no Bardigiano row is untouched.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        b."breedGeneticProfile",
        '{allowedAlleles,E_Extension}',
        '["E/e","E/E"]'::jsonb
      ),
      '{alleleWeights,E_Extension}',
      '{"E/e":0.38,"E/E":0.62}'::jsonb
    ),
    '{markingBias}',
    '{"face":{"none":0.6,"star":0.27,"strip":0.13},"legsGeneralProbability":0.07,"legSpecificProbabilities":{"coronet":0.57,"pastern":0.43},"maxLegsMarked":1}'::jsonb
  ),
  '{shadeBias,Bay}',
  '{"standard":0.4,"dark":0.6}'::jsonb
)
WHERE b."name" = 'Bardigiano'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object';

COMMIT;
