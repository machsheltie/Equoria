-- Equoria-wboyb: new American Cream Drafts start only in the colors their main studbook fully registers, Gold Champagne
-- and, very rarely, Gold Cream Champagne, without Sabino 1 or Rabicano (owner rulings Q-DESK-680 A, 693, 1090 A and
-- 1091 A). Data only; no schema change. Horses keep their genes and coats, and the allowed genes are not touched, so
-- foals inherit as before.
-- The row replaces only the values below, which equal its seed file in backend/data/breeds. A row that already holds
-- them is skipped, so running it again changes nothing.

BEGIN;

WITH src("name", "weights", "modifiers") AS (VALUES
  ('American Cream Draft', '{"E_Extension":{"e/e":1.0},"Ch_Champagne":{"Ch/n":0.598,"Ch/Ch":0.402},"SB1_Sabino1":{"n/n":1.0}}', '{"rabicano":0}')
),
target AS (
  SELECT b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb,
      'booleanModifiersPrevalence', (b."breedGeneticProfile" -> 'booleanModifiersPrevalence') || src."modifiers"::jsonb
    ) AS "profile"
  FROM "breeds" AS b JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
)
UPDATE "breeds" AS b SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id" AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
