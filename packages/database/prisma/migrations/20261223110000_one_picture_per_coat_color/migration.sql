-- One picture per named horse color (Equoria-6877c, owner ruling 2026-12-23: "we are just
-- going to have 1 variety of each horses named color instead of 2").
-- Data only; no schema change and no breed's genetics change.
--
-- The numbered pictures (bloodbay1.webp, rosegrey4.webp) left the game. Each breed below
-- now has one picture per color, bloodbay.webp.
-- 1. A horse of these breeds with no picture, or with a numbered picture of its own breed,
--    gets the picture of its color.
-- 2. Any horse still pointing at a numbered picture (another breed's, or a color name with
--    no picture) keeps the painting of that name, or goes back to its breed's own picture
--    when that name is gone, so no picture is broken.
-- Sealskin is Seal Buckskin (owner ruling 2026-12-23) and has no picture of its own any
-- more: a horse still named Sealskin, or still showing one, gets Seal Buckskin.
-- A picture from anywhere else was chosen and is not touched. Idempotent. New horses get
-- theirs at creation (backend/modules/horses/data/coatImages.mjs).

BEGIN;

CREATE TEMP TABLE IF NOT EXISTS "coatPictures" ON COMMIT DROP AS
WITH painted ("breedName", folder, "colorNames") AS (
  VALUES
    ('Abaco Barb', '/images/breeds/abacoBarb',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Black Seal Brown,'
     'Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown'),
    ('Abaga', '/images/breeds/abaga',
     'Fading Black,Nonfading Black,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,'
     'Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown'),
    ('Abyssinian', '/images/breeds/abyssinian',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,'
     'Seal Buckskin,Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,'
     'Red Chestnut,Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,'
     'Wild Perlino,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown,Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,'
     'Red Dun,Seal Brown Dunskin,Seal Dun,Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,'
     'Seal Brown Roan,Bay Dun Roan,Buckskin Roan,Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan'),
    ('Adaev', '/images/breeds/adaev',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,'
     'Seal Buckskin,Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,'
     'Red Chestnut,Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,'
     'Wild Perlino,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown,Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,'
     'Red Dun,Seal Brown Dunskin,Seal Dun,Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,'
     'Seal Brown Roan,Bay Dun Roan,Buckskin Roan,Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan'),
    ('Aegidienberger', '/images/breeds/aegidienberger',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,'
     'Seal Buckskin,Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,'
     'Red Chestnut,Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,'
     'Wild Perlino,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown,Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,'
     'Red Dun,Seal Brown Dunskin,Seal Dun,Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,'
     'Seal Brown Roan,Bay Dun Roan,Buckskin Roan,Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan,'
     'Silver Bay,Silver Black,Silver Buckskin,Silver Perlino,Silver Seal,Silver Smoky Black,'
     'Silver Smoky Cream,Silver Bay Dun,Silver Bay Roan,Silver Blue Roan,Silver Dapple Grulla,'
     'Silver Dunskin,Silver Grulla,Silver Seal Brown Dun'),
    ('Akhal-Teke', '/images/breeds/akhal-teke',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,'
     'Seal Buckskin,Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,'
     'Red Chestnut,Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,'
     'Wild Perlino,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown'),
    ('Alter Real', '/images/breeds/alterReal',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,'
     'Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,'
     'Standard Seal Brown'),
    ('American Saddlebred', '/images/breeds/american_saddlebred',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,'
     'Seal Buckskin,Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,'
     'Red Chestnut,Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,'
     'Wild Perlino,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown,Amber Champagne,Amber Cream Champagne,Classic Champagne,'
     'Classic Cream Champagne,Gold Champagne,Gold Cream Champagne,Ivory Champagne,Sable Champagne,'
     'Sable Cream Champagne,Wild Amber Champagne,Wild Amber Cream Champagne,Silver Bay,Silver Black,'
     'Silver Buckskin,Silver Perlino,Silver Seal,Silver Smoky Black,Silver Smoky Cream,'
     'Silver Amber Champagne,Silver Amber Cream Champagne,Silver Classic Champagne,'
     'Silver Classic Cream Champagne,Silver Ivory Champagne,Silver Sable Champagne,'
     'Silver Sable Cream Champagne,Dominant White,Compound Dominant White'),
    ('Hackney Pony', '/images/breeds/hackneyPony',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown'),
    ('Morgan', '/images/breeds/morgan',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,'
     'Seal Buckskin,Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,'
     'Red Chestnut,Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,'
     'Wild Perlino,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown,Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,'
     'Red Dun,Seal Brown Dunskin,Seal Dun,Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,'
     'Seal Brown Roan,Bay Dun Roan,Buckskin Roan,Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan,'
     'Silver Bay,Silver Black,Silver Buckskin,Silver Perlino,Silver Seal,Silver Smoky Black,'
     'Silver Smoky Cream,Silver Bay Dun,Silver Bay Roan,Silver Blue Roan,Silver Dapple Grulla,'
     'Silver Dunskin,Silver Grulla,Silver Seal Brown Dun')
), named AS (
  SELECT "breedName", folder, "colorName",
    folder || '/' || lower(replace("colorName", ' ', '')) || '.webp' AS url
  FROM painted, unnest(string_to_array("colorNames", ',')) AS "colorName"
)
SELECT "breedName", folder, "colorName", url FROM named
-- Color names that show another color's picture. No Abaga carries cream, so it has no
-- Seal Buckskin: an old Sealskin one is a seal brown.
UNION ALL
SELECT "breedName", folder, 'Sealskin', url
FROM named
WHERE "colorName" = 'Seal Buckskin' OR ("breedName" = 'Abaga' AND "colorName" = 'Standard Seal Brown')
UNION ALL
SELECT "breedName", folder, 'Dominant White Sabino', url
FROM named
WHERE "colorName" = 'Dominant White';

UPDATE "horses" AS h
SET "imageUrl" = p.url
FROM "breeds" AS b, "coatPictures" AS p
WHERE h."breedId" = b.id
  AND b."name" = p."breedName"
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p."colorName" = h."phenotype"->>'colorName'
  AND (
    h."imageUrl" IS NULL
    OR h."imageUrl" IN ('', '/images/samplehorse.JPG', '/images/samplehorse.jpg')
    OR h."imageUrl" ~ ('^' || p.folder || '/[a-z]+[0-9]+[.](webp|png|jpe?g)$')
  );

UPDATE "horses" AS h
SET "imageUrl" = COALESCE(
  (
    SELECT min(p.url)
    FROM "coatPictures" AS p
    WHERE p.folder || '/' || lower(replace(p."colorName", ' ', '')) || '.webp'
      = regexp_replace(h."imageUrl", '[0-9]+[.][a-z]+$', '.webp')
  ),
  '/images/samplehorse.JPG'
)
WHERE h."imageUrl" ~ '^/images/breeds/(abacoBarb|abaga|abyssinian|adaev|american_saddlebred|morgan)/[a-z]+[0-9]+[.](webp|png|jpe?g)$';

COMMIT;
