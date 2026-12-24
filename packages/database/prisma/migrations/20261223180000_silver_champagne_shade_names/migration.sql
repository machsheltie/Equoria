-- Light, standard and dark for the last sixteen seal, sable, ivory and silver colors
-- (Equoria-2zivy). Data only; no schema change, and no gene of any breed or horse changes.
--
-- Owner rulings: Q-DESK-645 gave these colors the shades of the closest color, Q-DESK-810
-- (2026-12-15) then gave every such color exactly light, standard and dark, and the 2026-12-22
-- rulings give every breed the same shades of a color. Eight breeds still held the older words.
--
-- 1. Each breed below takes the three words for the colors named beside it, as in its seed file
--    (backend/data/breeds). Three older words become three new ones with the same weights. Two
--    older words become three; the color itself stays exactly as common as it was.
-- 2. A horse of one of these colors that stores one of the older words reads the new word. Only
--    phenotype.shade changes, and only where the color and the older word both match. Its picture
--    goes by the color name, so it stays.
--
-- Every other shade of every other color is left alone. No new word is an older word of the same
-- color, so a second run matches no row.

BEGIN;

WITH src(name, shades) AS (
  VALUES
    ('American Paint Horse', '{
       "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Black": {"light": 0.3, "standard": 0.4, "dark": 0.3},
       "Silver Amber Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Ivory Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3}
     }'::jsonb),
    ('American Quarter Horse', '{
       "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Black": {"light": 0.3, "standard": 0.4, "dark": 0.3},
       "Silver Amber Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Ivory Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3}
     }'::jsonb),
    ('American Saddlebred', '{
       "Seal Buckskin": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Seal Perlino": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Ivory Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Black": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Perlino": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Cream": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Ivory Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333}
     }'::jsonb),
    ('American Warmblood', '{
       "Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Ivory Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Ivory Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333}
     }'::jsonb),
    ('Brumby', '{
       "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Black": {"light": 0.3, "standard": 0.4, "dark": 0.3},
       "Silver Perlino": {"light": 0.3, "standard": 0.4, "dark": 0.3},
       "Silver Smoky Cream": {"light": 0.3, "standard": 0.4, "dark": 0.3}
     }'::jsonb),
    ('Kentucky Mountain Saddle', '{
       "Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Ivory Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Ivory Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333}
     }'::jsonb),
    ('Quarab', '{
       "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Black": {"light": 0.3, "standard": 0.4, "dark": 0.3},
       "Silver Amber Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Amber Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Classic Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Sable Cream Champagne": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Ivory Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3}
     }'::jsonb),
    ('Swedish Warmblood', '{
       "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
       "Silver Smoky Black": {"light": 0.3, "standard": 0.4, "dark": 0.3}
     }'::jsonb)
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{shadeBias}',
  (b."breedGeneticProfile" -> 'shadeBias') || src.shades
)
FROM src
WHERE b."name" = src.name
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND (b."breedGeneticProfile" -> 'shadeBias')
    IS DISTINCT FROM ((b."breedGeneticProfile" -> 'shadeBias') || src.shades);

UPDATE "horses" AS h
SET "phenotype" = jsonb_set(h."phenotype", '{shade}', to_jsonb(m.new_shade))
FROM (
  VALUES
    ('Seal Buckskin', 'cream', 'light'),
    ('Seal Buckskin', 'golden', 'standard'),
    ('Seal Buckskin', 'burnished', 'dark'),
    ('Seal Perlino', 'cream', 'standard'),
    ('Seal Perlino', 'peachy', 'standard'),
    ('Sable Champagne', 'faded', 'light'),
    ('Sable Champagne', 'rich', 'dark'),
    ('Sable Cream Champagne', 'rich', 'standard'),
    ('Ivory Champagne', 'ice', 'light'),
    ('Ivory Champagne', 'peachy', 'standard'),
    ('Silver Seal', 'brushed bronze', 'standard'),
    ('Silver Seal', 'burnished', 'dark'),
    ('Silver Smoky Black', 'steel', 'light'),
    ('Silver Smoky Black', 'rich black', 'dark'),
    ('Silver Perlino', 'cream', 'standard'),
    ('Silver Perlino', 'peachy', 'standard'),
    ('Silver Smoky Cream', 'light cream', 'light'),
    ('Silver Smoky Cream', 'dark cream', 'dark'),
    ('Silver Amber Champagne', 'medium', 'standard'),
    ('Silver Amber Champagne', 'deep', 'dark'),
    ('Silver Classic Champagne', 'faded', 'light'),
    ('Silver Classic Champagne', 'rich', 'dark'),
    ('Silver Sable Champagne', 'faded', 'light'),
    ('Silver Sable Champagne', 'rich', 'dark'),
    ('Silver Amber Cream Champagne', 'rich', 'standard'),
    ('Silver Classic Cream Champagne', 'silver', 'standard'),
    ('Silver Classic Cream Champagne', 'charcoal', 'dark'),
    ('Silver Sable Cream Champagne', 'rich', 'standard'),
    ('Silver Ivory Champagne', 'ice', 'light'),
    ('Silver Ivory Champagne', 'peachy', 'standard')
) AS m(color_name, old_shade, new_shade)
WHERE jsonb_typeof(h."phenotype") = 'object'
  AND h."phenotype" ->> 'colorName' = m.color_name
  AND h."phenotype" ->> 'shade' = m.old_shade;

COMMIT;
