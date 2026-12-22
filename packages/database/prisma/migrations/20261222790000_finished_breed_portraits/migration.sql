-- Stacey's finished paintings for the Morgan, Adaev, Abyssinian, Abaco Barb and Abaga
-- (Equoria-fowzj, Q-DESK-984 and Q-DESK-993).
-- Data only; no schema change.
--
-- An existing horse of these breeds with no picture yet gets a painting of its own
-- color. A color with several paintings picks one at random, once. A horse with any
-- other picture is not touched. Idempotent. New horses roll theirs at creation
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
    ('Bay Dun', 'baydun', 1),
    ('Cremello Dun', 'cremellodun', 1),
    ('Dunalino', 'dunalino', 1),
    ('Dunskin', 'dunskin', 1),
    ('Grulla', 'grulla', 1),
    ('Perlino Dun', 'perlinodun', 1),
    ('Red Dun', 'reddun', 1),
    ('Seal Brown Dunskin', 'sealbrowndunskin', 1),
    ('Seal Dun', 'sealdun', 1),
    ('Smoky Cream Dun', 'smokycreamdun', 1),
    ('Smoky Grulla', 'smokygrulla', 1),
    ('Fleabitten Grey', 'fleabittengrey', 1),
    ('Light Dapple Grey', 'lightdapplegrey', 1),
    ('Rose Grey', 'rosegrey', 1),
    ('Steel Grey', 'steelgrey', 1),
    ('White Grey', 'whitegrey', 1),
    ('Classic Palomino', 'classicpalomino', 1),
    ('Bay Dun Roan', 'baydunroan', 1),
    ('Bay Roan', 'bayroan', 1),
    ('Blue Roan', 'blueroan', 1),
    ('Buckskin Roan', 'buckskinroan', 1),
    ('Grulla Roan', 'grullaroan', 1),
    ('Palomino Roan', 'palominoroan', 1),
    ('Perlino Roan', 'perlinoroan', 1),
    ('Red Dun Roan', 'reddunroan', 1),
    ('Red Roan', 'redroan', 1),
    ('Seal Brown Roan', 'sealbrownroan', 1),
    ('Black Seal Brown', 'blacksealbrown', 1),
    ('Chocolate Seal Brown', 'chocolatesealbrown', 1),
    ('Dark Seal Brown', 'darksealbrown', 1),
    ('Light Seal Brown', 'lightsealbrown', 1),
    ('Mahogany Seal Brown', 'mahoganysealbrown', 1),
    ('Standard Seal Brown', 'standardsealbrown', 1),
    ('Silver Bay', 'silverbay', 1),
    ('Silver Bay Dun', 'silverbaydun', 1),
    ('Silver Black', 'silverblack', 1),
    ('Silver Buckskin', 'silverbuckskin', 1),
    ('Silver Dapple Grulla', 'silverdapplegrulla', 1),
    ('Silver Dunskin', 'silverdunskin', 1),
    ('Silver Grulla', 'silvergrulla', 1),
    ('Silver Perlino', 'silverperlino', 1),
    ('Silver Seal', 'silverseal', 1),
    ('Silver Seal Brown Dun', 'silversealbrowndun', 1),
    ('Silver Smoky Black', 'silversmokyblack', 1),
    ('Silver Smoky Cream', 'silversmokycream', 1),
    ('Dapple Grey', 'dapplegrey', 2),
    ('Chocolate Palomino', 'chocolatepalomino', 2),
    ('Dark Palomino', 'darkpalomino', 2),
    ('Golden Palomino', 'goldenpalomino', 2),
    ('Isabella Palomino', 'isabellapalomino', 2),
    ('Light Palomino', 'lightpalomino', 2),
    ('Silver Bay Roan', 'silverbayroan', 2),
    ('Silver Blue Roan', 'silverblueroan', 2)
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/morgan/' || p.image_name
  || (1 + floor(random() * p.paintings))::int || '.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b.id
  AND b."name" = 'Morgan'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p.color_name = h."phenotype"->>'colorName'
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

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
    ('Bay Dun', 'baydun', 1),
    ('Cremello Dun', 'cremellodun', 1),
    ('Dunalino', 'dunalino', 1),
    ('Dunskin', 'dunskin', 1),
    ('Grulla', 'grulla', 1),
    ('Perlino Dun', 'perlinodun', 1),
    ('Red Dun', 'reddun', 1),
    ('Seal Brown Dunskin', 'sealbrowndunskin', 1),
    ('Seal Dun', 'sealdun', 1),
    ('Smoky Cream Dun', 'smokycreamdun', 1),
    ('Smoky Grulla', 'smokygrulla', 1),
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
    ('Bay Dun Roan', 'baydunroan', 1),
    ('Bay Roan', 'bayroan', 1),
    ('Blue Roan', 'blueroan', 1),
    ('Buckskin Roan', 'buckskinroan', 1),
    ('Grulla Roan', 'grullaroan', 1),
    ('Palomino Roan', 'palominoroan', 1),
    ('Perlino Roan', 'perlinoroan', 1),
    ('Red Dun Roan', 'reddunroan', 1),
    ('Red Roan', 'redroan', 1),
    ('Seal Brown Roan', 'sealbrownroan', 1),
    ('Black Seal Brown', 'blacksealbrown', 1),
    ('Chocolate Seal Brown', 'chocolatesealbrown', 1),
    ('Dark Seal Brown', 'darksealbrown', 1),
    ('Light Seal Brown', 'lightsealbrown', 1),
    ('Mahogany Seal Brown', 'mahoganysealbrown', 1),
    ('Standard Seal Brown', 'standardsealbrown', 1)
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/adaev/' || p.image_name
  || (1 + floor(random() * p.paintings))::int || '.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b.id
  AND b."name" = 'Adaev'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p.color_name = h."phenotype"->>'colorName'
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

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

WITH portraits(color_name, image_name, paintings) AS (
  VALUES
    ('Blood Bay', 'bloodbay', 1),
    ('Copper Bay', 'copperbay', 1),
    ('Golden Bay', 'goldenbay', 1),
    ('Honey Bay', 'honeybay', 1),
    ('Mahogany Bay', 'mahoganybay', 1),
    ('Standard Bay', 'standardbay', 1),
    ('Dark Chestnut', 'darkchestnut', 1),
    ('Light Chestnut', 'lightchestnut', 1),
    ('Liver Chestnut', 'liverchestnut', 1),
    ('Red Chestnut', 'redchestnut', 1),
    ('Sealskin', 'sealskin', 1),
    ('Bay Roan', 'bayroan', 1),
    ('Red Roan', 'redroan', 1),
    ('Seal Brown Roan', 'sealbrownroan', 1),
    ('Black Seal Brown', 'blacksealbrown', 1),
    ('Chocolate Seal Brown', 'chocolatesealbrown', 1),
    ('Dark Seal Brown', 'darksealbrown', 1),
    ('Light Seal Brown', 'lightsealbrown', 1),
    ('Mahogany Seal Brown', 'mahoganysealbrown', 1),
    ('Standard Seal Brown', 'standardsealbrown', 1)
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/abacoBarb/' || p.image_name
  || (1 + floor(random() * p.paintings))::int || '.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b.id
  AND b."name" = 'Abaco Barb'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p.color_name = h."phenotype"->>'colorName'
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

WITH portraits(color_name, image_name, paintings) AS (
  VALUES
    ('Fading Black', 'fadingblack', 1),
    ('Nonfading Black', 'nonfadingblack', 1),
    ('Sealskin', 'sealskin', 1),
    ('Black Seal Brown', 'blacksealbrown', 1),
    ('Chocolate Seal Brown', 'chocolatesealbrown', 1),
    ('Dark Seal Brown', 'darksealbrown', 1),
    ('Light Seal Brown', 'lightsealbrown', 1),
    ('Mahogany Seal Brown', 'mahoganysealbrown', 1),
    ('Standard Seal Brown', 'standardsealbrown', 1)
)
UPDATE "horses" AS h
SET "imageUrl" = '/images/breeds/abaga/' || p.image_name
  || (1 + floor(random() * p.paintings))::int || '.webp'
FROM "breeds" AS b, portraits AS p
WHERE h."breedId" = b.id
  AND b."name" = 'Abaga'
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p.color_name = h."phenotype"->>'colorName'
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('/images/samplehorse.JPG', '/images/samplehorse.jpg'));

COMMIT;
