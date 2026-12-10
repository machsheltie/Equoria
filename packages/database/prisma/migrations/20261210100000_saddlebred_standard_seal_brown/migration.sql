-- Equoria-ra3gs: American Saddlebreds roll every Seal Brown shade. Data only;
-- no schema change.
--
-- Owner ruling 2026-12-10 (in chat): "Saddlebreds should roll every shade of
-- seal brown." The breed listed six shades (dark, light, sealskin, black,
-- mahogany, chocolate) and left out standard, so Standard Seal Brown never
-- rolled. It now lists all seven, each equally likely (owner q270/q296):
-- 0.143 each, one of the seven equal slots
-- backend/modules/horses/services/coatShade.mjs rolls from.
--
-- breeds."breedGeneticProfile".shadeBias."Seal Brown" for the American
-- Saddlebred becomes exactly the line in its seed file
-- (backend/data/breeds/American Saddlebred.txt).
--
-- Existing horses keep their color, shade and portrait: only the breed
-- profile, used for new horses, changes. No horses row is touched.
--
-- Only "Seal Brown" under shadeBias is written; every other key of the profile
-- is left as it is. The guard skips a row that already holds the target, so
-- running it again changes nothing. A database with no such breed row (fresh,
-- before seeding) is untouched; seeding then reads the new file.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{shadeBias,"Seal Brown"}',
  '{"standard": 0.143, "dark": 0.143, "light": 0.143, "sealskin": 0.143, "black": 0.143, "mahogany": 0.143, "chocolate": 0.143}'::jsonb
)
WHERE b."name" = 'American Saddlebred'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND b."breedGeneticProfile" #> '{shadeBias,"Seal Brown"}' IS DISTINCT FROM
    '{"standard": 0.143, "dark": 0.143, "light": 0.143, "sealskin": 0.143, "black": 0.143, "mahogany": 0.143, "chocolate": 0.143}'::jsonb;

COMMIT;
