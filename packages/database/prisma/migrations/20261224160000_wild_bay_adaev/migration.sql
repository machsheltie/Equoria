-- Equoria-g3xl4: the starting horses of one more breed become as rare in Wild Bay as other breeds (owner ruling
-- Q-DESK-1133 A, 2026-12-24). Data only; no schema change. Horses keep their genes and coats.
-- The row replaces only the agouti weights, the bay shade table and the derived bay black mean, with values generated
-- from its seed file in backend/data/breeds. A row that already holds them is skipped, so running it again changes
-- nothing.

BEGIN;

WITH src("name", "weights", "shades", "means") AS (VALUES
  ('Adaev', '{"A_Agouti":{"a/a":0.25,"A/a":0.3564,"A/A":0.19008,"A/At":0.096,"At/At":0.012,"At/a":0.09,"A+/A":0.00192,"A+/a":0.0036}}', '{"Bay":{"light":0.167,"standard":0.167,"dark":0.167,"honey":0.167,"copper":0.167,"blood":0.167}}', '{"bayBlackDistribution":{"value":541,"status":"derived"}}')
),
target AS (
  SELECT b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb,
      'shadeBias', (b."breedGeneticProfile" -> 'shadeBias') || src."shades"::jsonb,
      'appearanceTendencyMeans', (b."breedGeneticProfile" -> 'appearanceTendencyMeans') || src."means"::jsonb
    ) AS "profile"
  FROM "breeds" AS b JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
)
UPDATE "breeds" AS b SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id" AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
