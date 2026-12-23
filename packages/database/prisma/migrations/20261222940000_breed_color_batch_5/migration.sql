-- Breed color batch 5 (Equoria-hvo8m, Equoria-zswzv). Data only; no schema change.
--
-- Rulings: face white is limited by sex where a studbook names one (Q-DESK-964 A), and a breed whose studbook bars leg
-- white rolls none (Q-DESK-853 A). Values equal backend/data/breeds. No horses row is touched, and a row that already
-- holds the target is skipped.

BEGIN;

WITH src("name", "markings") AS (VALUES
  ('Konik', '{"face":{"none":0.87,"star":0.09,"strip":0,"blaze":0,"snip":0.04},"faceBySex":{"male":{"none":1,"star":0,"strip":0,"blaze":0,"snip":0}},"legsGeneralProbability":0,"maxLegsMarked":0}'),
  ('Fjord horse', '{"face":{"none":0.84,"star":0.16,"strip":0,"blaze":0,"snip":0},"faceBySex":{"male":{"none":1,"star":0,"strip":0,"blaze":0,"snip":0}},"legsGeneralProbability":0}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'markingBias',
      CASE
        WHEN jsonb_typeof(b."breedGeneticProfile" -> 'markingBias') = 'object'
          THEN b."breedGeneticProfile" -> 'markingBias'
        ELSE '{}'::jsonb
      END || src."markings"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile") = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
