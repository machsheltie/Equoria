-- Equoria-r8khw: Abyssinians come in dun and roan again, each color with Stacey's painting.
-- Data only; no schema change.
--
-- Owner ruling 2026-12-23 (chat): "irl abyssinisns come in roan and dun. fix it". This replaces
-- the 2026-12-10 list (20261217540000_abyssinian_allowed_colors), which kept Dun nd2/nd2 only and
-- Roan rn/rn only. Values are generated from backend/data/breeds/Abyssinian.txt: Dun D/D 0.005,
-- D/nd2 0.095, nd2/nd2 0.90 (no nd1); Roan rn/rn 0.95, Rn/rn 0.05; and the shades of the 21 new
-- dun and roan colors.
--
-- Only this breed and its horses change. Every key is written whole, and the shade entries are
-- merged into the breed's own list, so running it again changes nothing.
--
-- Horses: no founder could be dun until now, but the breed rolled roan before the 2026-12-10 list
-- (Rn/rn 0.04), and that change left existing horses their coats. So an Abyssinian with no picture
-- whose color now has a painting gets it. A picture already there stays.

BEGIN;

WITH src("name", "allowed", "weights", "shades") AS (VALUES
  ('Abyssinian', '{"D_Dun":["D/D","D/nd2","nd2/nd2"],"Rn_Roan":["rn/rn","Rn/rn"]}', '{"D_Dun":{"D/D":0.005,"D/nd2":0.095,"nd2/nd2":0.9},"Rn_Roan":{"rn/rn":0.95,"Rn/rn":0.05}}', '{"Grulla":{"light":0.2,"standard":0.2,"mouse":0.2,"slate":0.2,"dark":0.2},"Red Dun":{"light":0.4,"standard":0.3,"dark":0.3},"Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Red Roan":{"light":0.45,"standard":0.35,"dark":0.2},"Blue Roan":{"light":0.4,"standard":0.4,"dark":0.2},"Red Dun Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Dunalino":{"light":0.3,"standard":0.4,"dark":0.3},"Palomino Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Cremello Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Grulla Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Smoky Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Smoky Cream Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Bay Dun Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Bay Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Dunskin":{"light":0.3,"standard":0.4,"dark":0.3},"Buckskin Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Brown Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Brown Dunskin":{"light":0.3,"standard":0.4,"dark":0.3}}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || src."allowed"::jsonb,
      'alleleWeights', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || src."weights"::jsonb,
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

-- A horse with no picture whose color now has a painting gets it. A picture already there stays.
WITH portraits("colorName", "imageName") AS (VALUES
  ('Bay Dun', 'baydun'),
  ('Bay Dun Roan', 'baydunroan'),
  ('Bay Roan', 'bayroan'),
  ('Blue Roan', 'blueroan'),
  ('Buckskin Roan', 'buckskinroan'),
  ('Cremello Dun', 'cremellodun'),
  ('Dunalino', 'dunalino'),
  ('Dunskin', 'dunskin'),
  ('Grulla', 'grulla'),
  ('Grulla Roan', 'grullaroan'),
  ('Palomino Roan', 'palominoroan'),
  ('Perlino Dun', 'perlinodun'),
  ('Perlino Roan', 'perlinoroan'),
  ('Red Dun', 'reddun'),
  ('Red Dun Roan', 'reddunroan'),
  ('Red Roan', 'redroan'),
  ('Seal Brown Dunskin', 'sealbrowndunskin'),
  ('Seal Brown Roan', 'sealbrownroan'),
  ('Seal Dun', 'sealdun'),
  ('Smoky Cream Dun', 'smokycreamdun'),
  ('Smoky Grulla', 'smokygrulla')
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/abyssinian/' || p."imageName" || '1.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b."id"
  AND b."name" = 'Abyssinian'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND h."phenotype" ->> 'colorName' = p."colorName"
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

COMMIT;
