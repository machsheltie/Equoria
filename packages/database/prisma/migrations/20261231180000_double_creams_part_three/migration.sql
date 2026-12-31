-- Equoria-dklvd.1 and Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; Chilean horse, Marajoara,
-- Pantaneiro, Peruvian Paso and Puruca Q-DESK-1306, Boerperd Q-DESK-1307, Dolehest Q-DESK-1308, Blazer horse and Gotland Russ
-- Q-DESK-1311): new horses of 38 more breeds can have two Creams, and those of the National Show Horse, the Spotted Saddle horse
-- and the Tori horse two splash genes, so every color and look a foal of these breeds can have is sold too. Before, a new horse
-- had at most one copy, and two were for foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'American Shetland Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.852, "n/Cr": 0.1421, "Cr/Cr": 0.0059}}
    }'::jsonb,
    'Baixadeiro', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.8274, "n/Cr": 0.1644, "Cr/Cr": 0.0082}}
    }'::jsonb,
    'Belgian Riding Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.914, "n/Cr": 0.0841, "Cr/Cr": 0.0019}}
    }'::jsonb,
    'Blazer horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}}
    }'::jsonb,
    'Boerperd', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013}}
    }'::jsonb,
    'Campeiro', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.5797, "n/Cr": 0.3634, "Cr/Cr": 0.0569}}
    }'::jsonb,
    'Canadian Rustic Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.67, "n/Cr": 0.2971, "Cr/Cr": 0.0329}}
    }'::jsonb,
    'Chilean horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013}}
    }'::jsonb,
    'Choctaw horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}}
    }'::jsonb,
    'Costa Rican Saddle Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013}}
    }'::jsonb,
    'Cuban Paso', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.938, "n/Cr": 0.061, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Danish Sport Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.846, "n/Cr": 0.1476, "Cr/Cr": 0.0064}}
    }'::jsonb,
    'Dolehest', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}}
    }'::jsonb,
    'Frederiksborger', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9, "n/Cr": 0.0974, "Cr/Cr": 0.0026}}
    }'::jsonb,
    'French Saddle Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.842, "n/Cr": 0.1512, "Cr/Cr": 0.0068}}
    }'::jsonb,
    'German Riding Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.8, "n/Cr": 0.1889, "Cr/Cr": 0.0111}}
    }'::jsonb,
    'Gotland Russ', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.859, "n/Cr": 0.1356, "Cr/Cr": 0.0054}}
    }'::jsonb,
    'Kentucky Mountain Saddle', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}}
    }'::jsonb,
    'Lavradeiro', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.7394, "n/Cr": 0.241, "Cr/Cr": 0.0196}}
    }'::jsonb,
    'Marajoara', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.795, "n/Cr": 0.1933, "Cr/Cr": 0.0117}}
    }'::jsonb,
    'Mongolian Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.815, "n/Cr": 0.1755, "Cr/Cr": 0.0095}}
    }'::jsonb,
    'National Show Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.91, "n/Cr": 0.0879, "Cr/Cr": 0.0021},
                        "SW_SplashWhite": {"n/n": 0.97, "SW1/n": 0.029, "SW1/SW1": 0.001}}
    }'::jsonb,
    'North American Sportpony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.8877, "n/Cr": 0.109, "Cr/Cr": 0.0033}}
    }'::jsonb,
    'Pampa horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}}
    }'::jsonb,
    'Pantaneiro', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.588, "n/Cr": 0.3576, "Cr/Cr": 0.0544}}
    }'::jsonb,
    'Peruvian Paso', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.91, "n/Cr": 0.0879, "Cr/Cr": 0.0021}}
    }'::jsonb,
    'Petiso Argentino', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.863, "n/Cr": 0.132, "Cr/Cr": 0.005}}
    }'::jsonb,
    'Piquira', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.835, "n/Cr": 0.1576, "Cr/Cr": 0.0074}}
    }'::jsonb,
    'Puruca', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9104, "n/Cr": 0.0875, "Cr/Cr": 0.0021}}
    }'::jsonb,
    'Quarter Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.75, "n/Cr": 0.2321, "Cr/Cr": 0.0179}}
    }'::jsonb,
    'Racking', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9, "n/Cr": 0.0974, "Cr/Cr": 0.0026}}
    }'::jsonb,
    'Spanish Jennet', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.88, "n/Cr": 0.1162, "Cr/Cr": 0.0038}}
    }'::jsonb,
    'Spotted Saddle horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.88, "n/Cr": 0.1162, "Cr/Cr": 0.0038},
                        "SW_SplashWhite": {"n/n": 0.9, "SW1/n": 0.0974, "SW1/SW1": 0.0026}}
    }'::jsonb,
    'Tiger Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9, "n/Cr": 0.0974, "Cr/Cr": 0.0026}}
    }'::jsonb,
    'Tori horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013},
                        "SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001}}
    }'::jsonb,
    'Turkoman horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.84, "n/Cr": 0.153, "Cr/Cr": 0.007}}
    }'::jsonb,
    'Walkaloosa', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9, "n/Cr": 0.0974, "Cr/Cr": 0.0026}}
    }'::jsonb,
    'Žemaitukas', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}}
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
