-- Breed color batch 10 (Equoria-wwrai). Data only; no schema change.
--
-- Rulings: every move is one small step or less, receiving colors included (Q-DESK-682 B). Values equal
-- backend/data/breeds. No horses row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "weights") AS (VALUES
  ('Breton horse', '{"E_Extension":{"e/e":0.665,"E/e":0.2382,"E/E":0.0968},"Rn_Roan":{"rn/rn":0.8,"Rn/rn":0.2}}'),
  ('Bosnian Mountain Horse', '{"D_Dun":{"D/nd1":0.03,"D/nd2":0.045,"nd1/nd1":0.0954,"nd1/nd2":0.1431,"nd2/nd2":0.6865}}')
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
