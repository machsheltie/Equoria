-- Equoria-dklvd.1 and Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; Ardennais Q-DESK-1311, Henson
-- horse Q-DESK-1307): new horses of 28 breeds can have two Creams, and new Banker horses two splash genes, so every color a
-- foal of these breeds can have is sold too. Before, a new horse had at most one copy, and two were for foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Anglo-Arabian', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Ardennais', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.998, "n/Cr": 0.0016, "Cr/Cr": 0.0004}}
    }'::jsonb,
    'Azerbaijan', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.97, "n/Cr": 0.029, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Banker horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}, "SW_SplashWhite": {"n/n": 0.97, "SW1/n": 0.029, "SW1/SW1": 0.001}}
    }'::jsonb,
    'Barb horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Belarusian Harness Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9875, "n/Cr": 0.0115, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Bhirum Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Bidet horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.97, "n/Cr": 0.029, "Cr/Cr": 0.001}}
    }'::jsonb,
    'British Warmblood', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Canadian Sport Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Canadian horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.99, "n/Cr": 0.009, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Carolina Marsh Tacky', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Chinese Mongolian', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Cumberland Island', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Dosanko', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Dutch Harness', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Estonian Native', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Florida Cracker Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Galiceno', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Henson horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Hungarian Warmblood', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.99, "n/Cr": 0.009, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Irish Sport (Hunter)', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Jeju horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Karabair', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Karabakh (Azer At)', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Kathiawari horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Kisber Felver', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Kiso horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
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
