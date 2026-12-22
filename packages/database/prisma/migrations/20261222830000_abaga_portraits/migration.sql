-- Stacey's finished Abaga paintings (Equoria-fowzj, Q-DESK-984 and Q-DESK-993).
-- Data only; no schema change.
--
-- An existing Abaga with no picture yet gets a painting of its own color. A color with
-- several paintings picks one at random, once. A horse with any other picture is not
-- touched. Idempotent. New horses roll theirs at creation
-- (backend/modules/horses/data/coatImages.mjs).

BEGIN;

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
