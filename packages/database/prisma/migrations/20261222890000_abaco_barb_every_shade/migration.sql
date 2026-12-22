-- Equoria-vwqcr: the Abaco Barb comes in every shade of black, chestnut, seal brown and bay, and
-- their roans, with Stacey's new pictures. Data only; no schema change.
--
-- Owner rulings 2026-12-22: "The Abaco Barb comes in all shades of black, chestnut, seal, bay, and
-- their corresponding shades of roan"; Sealskin belongs only to breeds that carry cream, and this one
-- does not. Values are generated from backend/data/breeds/Abaco Barb.txt.
--
-- Only this breed and its horses change. Every key is written whole, so the result is the same
-- whether 20261222880000 (Equoria-j6cg4) ran before this or not. Running it again changes nothing.

BEGIN;

WITH src("name", "allowed", "weights", "means", "shades") AS (VALUES
  ('Abaco Barb', '{"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a","A+/A+","A+/a","A+/A","A+/At"]}', '{"A_Agouti":{"a/a":0.04,"A/a":0.2534,"At/a":0.064,"A/A":0.4055,"A/At":0.2048,"At/At":0.0256,"A+/A":0.0041,"A+/a":0.0026}}', '{"bayBlackDistribution":{"value":526,"status":"derived"}}', '{"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Seal Brown":{"standard":0.167,"dark":0.167,"light":0.167,"black":0.167,"mahogany":0.167,"chocolate":0.167},"Bay Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Brown Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Black":{"standard":0.5,"faded":0.5}}')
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

-- A Sealskin Abaco Barb carries no cream, so it is a Standard Seal Brown.
UPDATE "horses" AS h
SET "phenotype" = jsonb_set(h."phenotype", '{colorName}', '"Standard Seal Brown"'::jsonb)
FROM "breeds" AS b
WHERE h."breedId" = b."id"
  AND b."name" = 'Abaco Barb'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND h."phenotype" ->> 'colorName' = 'Sealskin';

-- The Sealskin painting left the folder: no horse may still point at it.
UPDATE "horses"
SET "imageUrl" = '/images/breeds/abacoBarb/standardsealbrown1.webp'
WHERE "imageUrl" = '/images/breeds/abacoBarb/sealskin1.webp';

-- A horse with no picture whose color now has a painting gets it. A picture already there stays.
WITH portraits("colorName", "imageName") AS (VALUES
  ('Wild Bay', 'wildbay'),
  ('Fading Black', 'fadingblack'),
  ('Nonfading Black', 'nonfadingblack'),
  ('Golden Chestnut', 'goldenchestnut'),
  ('Standard Chestnut', 'standardchestnut'),
  ('Blue Roan', 'blueroan'),
  ('Standard Seal Brown', 'standardsealbrown')
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/abacoBarb/' || p."imageName" || '1.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b."id"
  AND b."name" = 'Abaco Barb'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND h."phenotype" ->> 'colorName' = p."colorName"
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

COMMIT;
