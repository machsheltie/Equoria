-- Stacey's finished Abaco Barb paintings (Equoria-fowzj, Q-DESK-984 and Q-DESK-993).
-- Data only; no schema change.
--
-- An existing Abaco Barb with no picture yet gets a painting of its own color. A color with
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

COMMIT;
