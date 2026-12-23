-- Breed color batch 6 (Equoria-ncpkv, Equoria-m2q36, Equoria-983tc, Equoria-h3vpf). Data only; no schema change.
--
-- Rulings: genes known from a few registered horses are rare (Q-DESK-681 A); other moves are one small step
-- (Q-DESK-682 B); genes and modifiers with no pure-breed evidence come out (Q-DESK-684, 760). Values equal
-- backend/data/breeds. No horses row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "modifiers") AS (VALUES
  ('Spanish Trotter', '{}', '{"G_Gray":{"g/g":0.995,"G/g":0.005},"Rn_Roan":{"rn/rn":0.95,"Rn/rn":0.05}}', '{}'),
  ('Ukrainian Riding', '{}', '{"G_Gray":{"g/g":0.95,"G/g":0.05}}', '{}'),
  ('Senner', '{}', '{"G_Gray":{"g/g":0.7,"G/g":0.3}}', '{}'),
  ('Spanish Jennet', '{}', '{"SB1_Sabino1":{"n/n":0.95,"SB1/n":0.05}}', '{}'),
  ('Selale', '{"SB1_Sabino1":["n/n"]}', '{"SB1_Sabino1":{"n/n":1}}', '{}'),
  ('Konik', '{}', '{}', '{"rabicano":0}'),
  ('Fjord horse', '{}', '{}', '{"rabicano":0}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || src."allowed"::jsonb,
      'alleleWeights', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || src."weights"::jsonb,
      'booleanModifiersPrevalence', COALESCE(b."breedGeneticProfile" -> 'booleanModifiersPrevalence', '{}'::jsonb) || src."modifiers"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
