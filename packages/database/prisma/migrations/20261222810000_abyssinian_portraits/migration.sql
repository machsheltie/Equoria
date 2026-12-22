-- Stacey's finished Abyssinian paintings (Equoria-fowzj, Q-DESK-984 and Q-DESK-993).
-- Data only; no schema change.
--
-- An existing Abyssinian with no picture yet gets a painting of its own color. A color with
-- several paintings picks one at random, once. A horse with any other picture is not
-- touched. Idempotent. New horses roll theirs at creation
-- (backend/modules/horses/data/coatImages.mjs).

BEGIN;

WITH portraits(color_name, image_name, paintings) AS (
  VALUES
    ('Blood Bay', 'bloodbay', 1),
    ('Copper Bay', 'copperbay', 1),
    ('Golden Bay', 'goldenbay', 1),
    ('Honey Bay', 'honeybay', 1),
    ('Mahogany Bay', 'mahoganybay', 1),
    ('Standard Bay', 'standardbay', 1),
    ('Wild Bay', 'wildbay', 1),
    ('Fading Black', 'fadingblack', 1),
    ('Nonfading Black', 'nonfadingblack', 1),
    ('Buttermilk Buckskin', 'buttermilkbuckskin', 1),
    ('Classic Buckskin', 'classicbuckskin', 1),
    ('Copper Buckskin', 'copperbuckskin', 1),
    ('Golden Buckskin', 'goldenbuckskin', 1),
    ('Seal Buckskin', 'sealbuckskin', 1),
    ('Wild Buckskin', 'wildbuckskin', 1),
    ('Dark Chestnut', 'darkchestnut', 1),
    ('Golden Chestnut', 'goldenchestnut', 1),
    ('Light Chestnut', 'lightchestnut', 1),
    ('Liver Chestnut', 'liverchestnut', 1),
    ('Red Chestnut', 'redchestnut', 1),
    ('Standard Chestnut', 'standardchestnut', 1),
    ('Cremello', 'cremello', 1),
    ('Perlino', 'perlino', 1),
    ('Seal Perlino', 'sealperlino', 1),
    ('Sealskin', 'sealskin', 1),
    ('Smoky Black', 'smokyblack', 1),
    ('Smoky Cream', 'smokycream', 1),
    ('Wild Perlino', 'wildperlino', 1),
    ('Dapple Grey', 'dapplegrey', 1),
    ('Fleabitten Grey', 'fleabittengrey', 1),
    ('Light Dapple Grey', 'lightdapplegrey', 1),
    ('Rose Grey', 'rosegrey', 1),
    ('Steel Grey', 'steelgrey', 1),
    ('White Grey', 'whitegrey', 1),
    ('Chocolate Palomino', 'chocolatepalomino', 1),
    ('Classic Palomino', 'classicpalomino', 1),
    ('Dark Palomino', 'darkpalomino', 1),
    ('Golden Palomino', 'goldenpalomino', 1),
    ('Isabella Palomino', 'isabellapalomino', 1),
    ('Light Palomino', 'lightpalomino', 1),
    ('Black Seal Brown', 'blacksealbrown', 1),
    ('Chocolate Seal Brown', 'chocolatesealbrown', 1),
    ('Dark Seal Brown', 'darksealbrown', 1),
    ('Light Seal Brown', 'lightsealbrown', 1),
    ('Mahogany Seal Brown', 'mahoganysealbrown', 1),
    ('Standard Seal Brown', 'standardsealbrown', 1)
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/abyssinian/' || p.image_name
  || (1 + floor(random() * p.paintings))::int || '.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b.id
  AND b."name" = 'Abyssinian'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p.color_name = h."phenotype"->>'colorName'
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

COMMIT;
