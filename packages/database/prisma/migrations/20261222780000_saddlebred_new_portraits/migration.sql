-- Stacey's new American Saddlebred paintings (Equoria-fowzj, Q-DESK-984 and Q-DESK-993).
-- Data only; no schema change.
--
-- 1. Her new set replaces the older pictures, so an existing Saddlebred gets a picture
--    of its own color: when it has no picture yet, when its color used to borrow
--    another color's picture, or when its file is no longer in the game. A color with
--    several paintings picks one at random, once.
-- 2. Any other horse that still points at a removed file gets the new painting of the
--    same name, so no picture is broken.
--
-- A horse that already shows a picture of its color, or a picture from anywhere else,
-- is not touched. Idempotent. New horses roll theirs at creation
-- (backend/modules/horses/data/coatImages.mjs).

BEGIN;

WITH portraits(color_name, image_name, paintings) AS (
  VALUES
    ('Standard Bay', 'standardbay', 1),
    ('Mahogany Bay', 'mahoganybay', 1),
    ('Golden Bay', 'goldenbay', 1),
    ('Blood Bay', 'bloodbay', 1),
    ('Copper Bay', 'copperbay', 1),
    ('Honey Bay', 'honeybay', 1),
    ('Wild Bay', 'wildbay', 1),
    ('Standard Chestnut', 'standardchestnut', 1),
    ('Red Chestnut', 'redchestnut', 1),
    ('Dark Chestnut', 'darkchestnut', 1),
    ('Liver Chestnut', 'liverchestnut', 1),
    ('Light Chestnut', 'lightchestnut', 1),
    ('Golden Chestnut', 'goldenchestnut', 1),
    ('Nonfading Black', 'nonfadingblack', 1),
    ('Fading Black', 'fadingblack', 1),
    ('Smoky Black', 'smokyblack', 1),
    ('Golden Buckskin', 'goldenbuckskin', 1),
    ('Classic Buckskin', 'classicbuckskin', 1),
    ('Buttermilk Buckskin', 'buttermilkbuckskin', 1),
    ('Copper Buckskin', 'copperbuckskin', 1),
    ('Seal Buckskin', 'sealbuckskin', 1),
    ('Wild Buckskin', 'wildbuckskin', 1),
    ('Classic Palomino', 'classicpalomino', 1),
    ('Golden Palomino', 'goldenpalomino', 1),
    ('Light Palomino', 'lightpalomino', 1),
    ('Dark Palomino', 'darkpalomino', 1),
    ('Chocolate Palomino', 'chocolatepalomino', 1),
    ('Isabella Palomino', 'isabellapalomino', 1),
    ('Cremello', 'cremello', 1),
    ('Perlino', 'perlino', 1),
    ('Seal Perlino', 'sealperlino', 1),
    ('Wild Perlino', 'wildperlino', 1),
    ('Smoky Cream', 'smokycream', 1),
    ('Standard Seal Brown', 'standardsealbrown', 1),
    ('Dark Seal Brown', 'darksealbrown', 1),
    ('Light Seal Brown', 'lightsealbrown', 1),
    ('Black Seal Brown', 'blacksealbrown', 1),
    ('Mahogany Seal Brown', 'mahoganysealbrown', 1),
    ('Chocolate Seal Brown', 'chocolatesealbrown', 1),
    ('Sealskin', 'sealskin', 1),
    ('Gold Champagne', 'goldchampagne', 1),
    ('Classic Champagne', 'classicchampagne', 1),
    ('Amber Champagne', 'amberchampagne', 1),
    ('Wild Amber Champagne', 'wildamberchampagne', 1),
    ('Sable Champagne', 'sablechampagne', 1),
    ('Gold Cream Champagne', 'goldcreamchampagne', 1),
    ('Classic Cream Champagne', 'classiccreamchampagne', 1),
    ('Amber Cream Champagne', 'ambercreamchampagne', 1),
    ('Wild Amber Cream Champagne', 'wildambercreamchampagne', 1),
    ('Sable Cream Champagne', 'sablecreamchampagne', 1),
    ('Ivory Champagne', 'ivorychampagne', 1),
    ('Silver Bay', 'silverbay', 1),
    ('Silver Black', 'silverblack', 1),
    ('Silver Buckskin', 'silverbuckskin', 1),
    ('Silver Seal', 'silverseal', 1),
    ('Silver Smoky Black', 'silversmokyblack', 1),
    ('Silver Perlino', 'silverperlino', 1),
    ('Silver Smoky Cream', 'silversmokycream', 1),
    ('Silver Amber Champagne', 'silveramberchampagne', 1),
    ('Silver Classic Champagne', 'silverclassicchampagne', 1),
    ('Silver Sable Champagne', 'silversablechampagne', 1),
    ('Silver Amber Cream Champagne', 'silverambercreamchampagne', 1),
    ('Silver Classic Cream Champagne', 'silverclassiccreamchampagne', 1),
    ('Silver Sable Cream Champagne', 'silversablecreamchampagne', 1),
    ('Silver Ivory Champagne', 'silverivorychampagne', 1),
    ('Compound Dominant White', 'compounddominantwhite', 1),
    ('Dapple Grey', 'dapplegrey', 4),
    ('Light Dapple Grey', 'lightdapplegrey', 4),
    ('Fleabitten Grey', 'fleabittengrey', 4),
    ('White Grey', 'whitegrey', 4),
    ('Rose Grey', 'rosegrey', 6),
    ('Steel Grey', 'steelgrey', 2),
    ('Dominant White', 'dominantwhite', 2),
    ('Dominant White Sabino', 'dominantwhite', 2)
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/american_saddlebred/' || p.image_name
  || (1 + floor(random() * p.paintings))::int || '.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b.id
  AND b."name" = 'American Saddlebred'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p.color_name = h."phenotype"->>'colorName'
  AND (
    h."imageUrl" IS NULL
    OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg')
    OR (
      starts_with(h."imageUrl", '/images/breeds/american_saddlebred/')
      AND h."imageUrl" !~ ('/' || p.image_name || '[1-' || p.paintings || '][.]webp$')
    )
  );

UPDATE "horses"
SET "imageUrl" = replace(
  regexp_replace("imageUrl", '[0-9]+[.]webp$', '1.webp'),
  'classsicchampagne',
  'classicchampagne'
)
WHERE "imageUrl" IN (
  '/images/breeds/american_saddlebred/amberchampagne2.webp',
  '/images/breeds/american_saddlebred/ambercreamchampagne2.webp',
  '/images/breeds/american_saddlebred/bloodbay2.webp',
  '/images/breeds/american_saddlebred/buttermilkbuckskin2.webp',
  '/images/breeds/american_saddlebred/chocolatepalomino2.webp',
  '/images/breeds/american_saddlebred/classicbuckskin2.webp',
  '/images/breeds/american_saddlebred/classiccreamchampagne2.webp',
  '/images/breeds/american_saddlebred/classicpalomino2.webp',
  '/images/breeds/american_saddlebred/classsicchampagne1.webp',
  '/images/breeds/american_saddlebred/classsicchampagne2.webp',
  '/images/breeds/american_saddlebred/copperbay2.webp',
  '/images/breeds/american_saddlebred/cremello2.webp',
  '/images/breeds/american_saddlebred/darkchestnut2.webp',
  '/images/breeds/american_saddlebred/darkpalomino2.webp',
  '/images/breeds/american_saddlebred/darksealbrown2.webp',
  '/images/breeds/american_saddlebred/fadingblack2.webp',
  '/images/breeds/american_saddlebred/goldchampagne2.webp',
  '/images/breeds/american_saddlebred/goldcreamchampagne2.webp',
  '/images/breeds/american_saddlebred/goldenbay2.webp',
  '/images/breeds/american_saddlebred/goldenbuckskin2.webp',
  '/images/breeds/american_saddlebred/goldenchestnut2.webp',
  '/images/breeds/american_saddlebred/goldenpalomino2.webp',
  '/images/breeds/american_saddlebred/ivorychampagne2.webp',
  '/images/breeds/american_saddlebred/lightchestnut2.webp',
  '/images/breeds/american_saddlebred/lightpalomino2.webp',
  '/images/breeds/american_saddlebred/lightsealbrown2.webp',
  '/images/breeds/american_saddlebred/liverchestnut2.webp',
  '/images/breeds/american_saddlebred/mahoganybay2.webp',
  '/images/breeds/american_saddlebred/nonfadingblack2.webp',
  '/images/breeds/american_saddlebred/perlino2.webp',
  '/images/breeds/american_saddlebred/redchestnut2.webp',
  '/images/breeds/american_saddlebred/sablechampagne2.webp',
  '/images/breeds/american_saddlebred/sealperlino2.webp',
  '/images/breeds/american_saddlebred/sealskin2.webp',
  '/images/breeds/american_saddlebred/smokyblack2.webp',
  '/images/breeds/american_saddlebred/smokycream2.webp',
  '/images/breeds/american_saddlebred/standardbay2.webp',
  '/images/breeds/american_saddlebred/wildbay2.webp'
);

COMMIT;
