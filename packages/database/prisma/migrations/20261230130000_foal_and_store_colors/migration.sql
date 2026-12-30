-- Equoria-ivxf3 (owner ruling 2026-12-30, chat-1230-cream-draft): the American Cream Draft comes only in Gold Champagne and
-- Gold Cream Champagne, foals too. Its foals can no longer get a black base, no Champagne or two Creams, whatever their
-- parents carry. New horses are as they were.
-- Equoria-qjrqr (owner ruling 2026-12-30, chat-1230-no-foal-only-colors): new American Miniature Horses can have two Creams or
-- two leopard copies, so every color a foal of the breed can have is sold too.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Every other key of a profile stays. A row that already holds them is
-- skipped, so a second run writes nothing. A breed that is not in the table yet comes with the seed load, with the right
-- values. If a row's profile cannot take the change, the migration stops, names the breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'American Cream Draft', '{
      "allowedAlleles": {"E_Extension": ["e/e"], "Ch_Champagne": ["Ch/n", "Ch/Ch"]},
      "disallowedCombinations": {"Cr_Cream": ["Cr/Cr"], "Ch_Champagne": ["n/n"]}
    }'::jsonb,
    'American Miniature Horse', '{
      "allowedAlleles": {
        "Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
        "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]
      },
      "alleleWeights": {
        "Cr_Cream": {"n/n": 0.7955, "n/Cr": 0.1928, "Cr/Cr": 0.0117},
        "LP_LeopardComplex": {"lp/lp": 0.875, "LP/lp": 0.1208, "LP/LP": 0.0042}
      }
    }'::jsonb
  );
  "broken" text;
BEGIN
  SELECT string_agg(b."name", ', ' ORDER BY b."name") INTO "broken"
  FROM "breeds" AS b JOIN jsonb_each("targets") AS target ON target.key = b."name"
  WHERE EXISTS (
    SELECT 1 FROM jsonb_each(target.value) AS section
    WHERE jsonb_typeof(b."breedGeneticProfile" -> section.key) IS DISTINCT FROM 'object'
  );
  IF "broken" IS NOT NULL THEN
    RAISE EXCEPTION 'the profile of a breed cannot take the change: %', "broken"
      USING HINT = 'Load the breed profiles from the seed files (npm run seed:breeds), then run the migration again.';
  END IF;

  WITH changed AS (
    SELECT b."id", b."breedGeneticProfile" || (
      SELECT jsonb_object_agg(section.key, (b."breedGeneticProfile" -> section.key) || section.value)
      FROM jsonb_each(target.value) AS section
    ) AS "profile"
    FROM "breeds" AS b JOIN jsonb_each("targets") AS target ON target.key = b."name"
  )
  UPDATE "breeds" AS b SET "breedGeneticProfile" = changed."profile"
  FROM changed
  WHERE b."id" = changed."id" AND b."breedGeneticProfile" IS DISTINCT FROM changed."profile";
END $$;
