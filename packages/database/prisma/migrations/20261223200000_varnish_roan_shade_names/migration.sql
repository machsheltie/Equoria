-- Varnish Roan, Light Varnish Roan and Dark Varnish Roan (Equoria-2x8b5). Data only; no schema change, and no gene of
-- any breed or horse changes.
--
-- Owner rulings 2026-12-23: Q-DESK-1080 (the first shade is just "Varnish Roan", never "Roan Wash Varnish Roan") and
-- Q-DESK-1105 B (the other two are Light Varnish Roan and Dark Varnish Roan). The faded one is the light one and the
-- peppered one the dark one.
--
-- 1. Each breed below takes the three words for Varnish Roan, as in its seed file (backend/data/breeds). Each word keeps
--    the weight of the word it replaces.
-- 2. A Varnish Roan horse that stores one of the older words reads the new word. Only phenotype.shade changes, and only
--    where the color and the older word both match. Its picture goes by the color name, so it stays.
--
-- Every other color is left alone, the three Frost Roan Varnish colors too. No new word is an older word, so a second
-- run matches no row.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{shadeBias,Varnish Roan}',
  '{"standard": 0.4, "dark": 0.4, "light": 0.2}'::jsonb
)
WHERE "name" IN (
    'Altai',
    'American Bashkir Curly',
    'American Indian Horse',
    'American Miniature Horse',
    'American Warmblood',
    'Appaloosa',
    'AraAppaloosa',
    'British Spotted Pony',
    'Choctaw horse',
    'Colonial Spanish horse',
    'Colorado Ranger',
    'Datong horse',
    'Dutch Miniature',
    'Falabella',
    'German Classic Pony',
    'Gotland Russ',
    'Knabstrupper',
    'Miquelon horse',
    'Mustang',
    'Nez Perce',
    'Noriker horse',
    'Polish Half-bred',
    'Pony Of The Americas',
    'South German Coldblood',
    'Spanish Jennet',
    'Spanish Mustang',
    'Tiger Horse',
    'Tushetian horse',
    'Walkaloosa'
  )
  AND jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
  AND ("breedGeneticProfile" #> '{shadeBias,Varnish Roan}')
    IS DISTINCT FROM '{"standard": 0.4, "dark": 0.4, "light": 0.2}'::jsonb;

UPDATE "horses" AS h
SET "phenotype" = jsonb_set(h."phenotype", '{shade}', to_jsonb(m.new_shade))
FROM (
  VALUES
    ('Varnish Roan', 'roan wash', 'standard'),
    ('Varnish Roan', 'faded', 'light'),
    ('Varnish Roan', 'peppered', 'dark')
) AS m(color_name, old_shade, new_shade)
WHERE jsonb_typeof(h."phenotype") = 'object'
  AND h."phenotype" ->> 'colorName' = m.color_name
  AND h."phenotype" ->> 'shade' = m.old_shade;

COMMIT;
