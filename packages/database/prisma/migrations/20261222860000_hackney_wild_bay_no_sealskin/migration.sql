-- Equoria-j6cg4.1: both Hackneys roll Wild Bay and never Sealskin. Data only; no schema change.
--
-- Owner rulings 2026-12-22: every bay breed can be wild bay, rarely; Sealskin belongs only to breeds
-- that carry cream. The Hackney Horse also gets the bay and chestnut shades it lacked. Values are
-- generated from backend/data/breeds. No horses row is touched, and a row that already holds the
-- target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "means", "shades") AS (VALUES
  ('Hackney Horse', '{"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a","A+/A+","A+/a","A+/A","A+/At"]}', '{"A_Agouti":{"a/a":0.3,"A/a":0.3564,"A/A":0.1584,"A/At":0.08,"At/At":0.01,"At/a":0.09,"A+/A":0.0016,"A+/a":0.0036}}', '{"bayBlackDistribution":{"value":543,"status":"derived"}}', '{"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.167,"dark":0.167,"light":0.167,"black":0.167,"mahogany":0.167,"chocolate":0.167}}'),
  ('Hackney Pony', '{"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a","A+/A+","A+/a","A+/A","A+/At"]}', '{"A_Agouti":{"a/a":0.2697,"A/a":0.2772,"At/a":0.07,"A/A":0.241,"A/At":0.1217,"At/At":0.0152,"A+/A":0.0024,"A+/a":0.0028}}', '{"bayBlackDistribution":{"value":540,"status":"derived"}}', '{"Seal Brown":{"standard":0.167,"dark":0.167,"light":0.167,"black":0.167,"mahogany":0.167,"chocolate":0.167}}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || src."allowed"::jsonb,
      'alleleWeights', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || src."weights"::jsonb,
      'appearanceTendencyMeans', COALESCE(b."breedGeneticProfile" -> 'appearanceTendencyMeans', '{}'::jsonb) || src."means"::jsonb,
      'shadeBias', COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) || src."shades"::jsonb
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
