-- Breed color batch 11 (Equoria-wk6vq). Data only; no schema change.
--
-- Rulings: a color known from a few registered horses is very rare (Q-DESK-681 A); the other two moves are one small
-- step, receiving colors included (Q-DESK-682 B). Values equal backend/data/breeds. No horses row is touched, and a
-- row that already holds the target is skipped.

BEGIN;

WITH src("name", "weights") AS (VALUES
  ('Spanish Trotter', '{"Rn_Roan":{"rn/rn":0.995,"Rn/rn":0.005}}'),
  ('Senner', '{"G_Gray":{"g/g":0.75,"G/g":0.25}}'),
  ('Standardbred', '{"E_Extension":{"e/e":0.1,"E/e":0.45,"E/E":0.45}}')
),
target AS (
  SELECT b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb
    ) AS "profile"
  FROM "breeds" AS b JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
)
UPDATE "breeds" AS b SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id" AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
