-- Owner ruling 2026-12-07 (Equoria-mg8dm): "Light yellow chestnut needs to be
-- renamed game-wide as light chestnut." A name change only: no odds, shades or
-- genetics change. Data only; no schema change.
--
-- The one place a horse's coat color name is stored is horses."phenotype"
-- (schema: "The one source of a horse's color and markings"): its "colorName",
-- and in the appearance naming slice its "underlyingColorName" and related name
-- keys. No other table copies the name (portraits are keyed by file name,
-- breed profiles by shade key such as 'light').
--
-- Every JSON string value in a horse's phenotype that is exactly
-- "Light Yellow Chestnut" becomes "Light Chestnut". Only whole values are
-- matched (the quotes are part of the pattern), so no other name changes.
-- Running it again changes nothing: no row then holds the old name.

UPDATE horses
SET phenotype = replace(phenotype::text, '"Light Yellow Chestnut"', '"Light Chestnut"')::jsonb
WHERE phenotype::text LIKE '%"Light Yellow Chestnut"%';
