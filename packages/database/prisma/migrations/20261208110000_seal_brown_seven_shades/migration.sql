-- Equoria-yi7o2: Seal Brown gets three more shades, game-wide. Data only; no
-- schema change.
--
-- Owner ruling 2026-12-08 (in chat): "Since we have 6 shades of bay (plus wild
-- bay) and six shades of chestnut, I am adding 3 additional shades of seal
-- brown. We need to update it game-wide: black seal brown, mahogany seal brown
-- and chocolate seal brown." The four existing shades stay; the shade keys
-- black, mahogany and chocolate name Black, Mahogany and Chocolate Seal Brown
-- (backend/modules/horses/services/coatColorNaming.mjs familyShadeNames).
--
-- Only the American Saddlebred and the Morgan USA carry At, so only they list
-- Seal Brown shades. breeds."breedGeneticProfile".shadeBias."Seal Brown" for
-- each becomes exactly the line in its seed file (backend/data/breeds/*.txt):
--   - American Saddlebred: every shade equally likely (owner q270/q296), so
--     the three old shades and the three new ones are 0.167 each (was dark,
--     light, sealskin 0.333 each).
--   - Morgan USA: each new shade 0.1, one of the ten 0.1 slots
--     backend/modules/horses/services/coatShade.mjs rolls from, as for the
--     Morgan's rarer Bay shades. They come from standard 0.3 -> 0.2, dark
--     0.3 -> 0.2 and sealskin 0.2 -> 0.1; light stays 0.2.
--
-- Existing horses keep their color, shade and portrait: only the breed
-- profile, used for new horses, changes. No horses row is touched.
--
-- Only "Seal Brown" under shadeBias is written; every other key of the profile
-- is left as it is. The guard skips a row that already holds the target, so
-- running it again changes nothing. A database with no such breed row (fresh,
-- before seeding) is untouched; seeding then reads the new files.

BEGIN;

WITH src(name, shades) AS (
  VALUES
    ('American Saddlebred',
     '{"dark": 0.167, "light": 0.167, "sealskin": 0.167, "black": 0.167, "mahogany": 0.167, "chocolate": 0.167}'::jsonb),
    ('Morgan USA',
     '{"standard": 0.2, "dark": 0.2, "light": 0.2, "sealskin": 0.1, "black": 0.1, "mahogany": 0.1, "chocolate": 0.1}'::jsonb)
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(b."breedGeneticProfile", '{shadeBias,"Seal Brown"}', src.shades)
FROM src
WHERE b."name" = src.name
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND b."breedGeneticProfile" #> '{shadeBias,"Seal Brown"}' IS DISTINCT FROM src.shades;

COMMIT;
