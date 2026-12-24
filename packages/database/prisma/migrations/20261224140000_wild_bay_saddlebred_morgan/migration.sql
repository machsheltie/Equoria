-- Equoria-jjeol: the starting horses of two breeds become as rare in Wild Bay as other breeds (owner ruling
-- Q-DESK-1098 B, 2026-12-24). Data only; no schema change. Horses keep their genes and coats.
-- Each row replaces only the agouti weights, the bay shade table and the derived bay black mean, with values generated
-- from the seed files in backend/data/breeds. A row that already holds them is skipped, so running it again changes
-- nothing.

BEGIN;

WITH src("name", "weights", "shades", "means") AS (VALUES
  ('American Saddlebred', '{"A_Agouti":{"a/a":0.268,"A/a":0.3663,"A/A":0.2178,"A/At":0.036,"At/At":0.01,"At/a":0.096,"A+/A":0.0022,"A+/a":0.0037}}', '{"Bay":{"light":0.167,"standard":0.167,"dark":0.167,"blood":0.167,"copper":0.167,"honey":0.167}}', '{"bayBlackDistribution":{"value":530,"status":"derived"}}'),
  ('Morgan', '{"A_Agouti":{"a/a":0.293,"A/a":0.4059,"A/A":0.14157,"A/At":0.061,"At/At":0.006,"At/a":0.087,"A+/A":0.00143,"A+/a":0.0041}}', '{"Bay":{"light":0.1,"standard":0.3,"dark":0.2,"blood":0.2,"copper":0.1,"honey":0.1}}', '{"bayBlackDistribution":{"value":537,"status":"derived"}}')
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
