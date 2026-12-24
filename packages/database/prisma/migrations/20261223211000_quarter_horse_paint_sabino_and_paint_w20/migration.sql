-- Sabino 1 in the Quarter Horse and the Paint Horse, and W20 in the Paint Horse (Equoria-izb82, Equoria-tm7x6). Data only;
-- no schema change.
--
-- Owner rulings: Sabino 1 goes straight down to about 1 founder in 200 (Q-DESK-1040 C); W20, the gene that adds extra white
-- to the face and legs, takes one small step up (Q-DESK-1041 A). Values equal backend/data/breeds. Splash White is not
-- changed. No horses row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "weights") AS (VALUES
  ('American Quarter Horse', '{"SB1_Sabino1":{"n/n":0.995,"SB1/n":0.005}}'),
  ('American Paint Horse', '{"SB1_Sabino1":{"n/n":0.995,"SB1/n":0.005},"W_DominantWhite":{"w/w":0.941,"W10/w":0.004,"W22/w":0.005,"W20/w":0.05}}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
