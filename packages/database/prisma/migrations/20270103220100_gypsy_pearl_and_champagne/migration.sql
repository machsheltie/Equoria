-- Equoria-m17cc (owner ruling Q-DESK-969 A): new Gypsy horses can have Pearl and Champagne, each in one copy or two, very rarely.
-- Evidence: Avila et al. 2022 (PMC9498372, section 3.2) found Pearl in Gypsy Cobs and Gypsy Vanners and Champagne in Gypsy Cobs,
-- and the Gypsy Cob standard says that the breed can be any color. The 41 new coats get shade tables, as in other breeds.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal backend/data/breeds/Gypsy horse.txt. Every other key of the profile stays. A row that already holds the
-- values is skipped, so a second run writes nothing. If the breed is not in the table yet, the seed load brings it with the
-- right values. If its allowed pairs, weights or shade tables are missing, empty or not an object, the migration stops, names
-- the breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Gypsy horse', '{
      "allowedAlleles": {
        "Ch_Champagne": ["n/n", "Ch/n", "Ch/Ch"],
        "Prl_Pearl": ["n/n", "n/prl", "prl/prl"]
      },
      "alleleWeights": {
        "Ch_Champagne": {"n/n": 0.995, "Ch/n": 0.004, "Ch/Ch": 0.001},
        "Prl_Pearl": {"n/n": 0.995, "n/prl": 0.004, "prl/prl": 0.001}
      },
      "shadeBias": {
        "Gold Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Amber Champagne": {"light": 0.3, "standard": 0.7},
        "Wild Amber Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Classic Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Sable Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Gold Cream Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Amber Cream Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Wild Amber Cream Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Classic Cream Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Sable Cream Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Ivory Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Chestnut Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Bay Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Wild Bay Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Seal Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Black Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Palomino Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Buckskin Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Wild Buckskin Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Seal Brown Pearl Cream": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Smoky Black Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Cremello Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Perlino Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Wild Perlino Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Seal Perlino Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Smoky Cream Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Gold Champagne Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Amber Champagne Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Wild Amber Champagne Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Classic Champagne Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Sable Champagne Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Gold Cream Pearl Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Amber Cream Pearl Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Wild Amber Cream Champagne Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Classic Cream Pearl Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Sable Cream Pearl Champagne": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Snowdrop Chestnut Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Snowdrop Bay Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Snowdrop Wild Bay Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Snowdrop Seal Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Snowdrop Black Pearl": {"light": 0.3, "standard": 0.4, "dark": 0.3}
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
      OR b."breedGeneticProfile" -> section.key = '{}'::jsonb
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
