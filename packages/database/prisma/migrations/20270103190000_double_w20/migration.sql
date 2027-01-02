-- Equoria-dklvd.1, with Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors): new horses of 18 breeds can
-- have two copies of W20, which adds white to the body; in five of them two Creams, in the Lusitano two Pearls and in six two
-- splash genes as well, so every color and look a foal of these breeds can have is sold too. Before, a new horse had at most
-- one copy of each of these, and two were for foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Adaev', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'American Miniature Horse', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W13/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.9825, "W13/w": 0.0125, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Andalusian', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Appaloosa', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.97, "SW1/n": 0.029, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Chincoteague pony', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Connemara pony', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Dutch Warmblood', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001},
                         "SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Freiberger', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W1/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.99, "W20/w": 0.004, "W1/w": 0.005, "W20/W20": 0.001}}
    }'::jsonb,
    'Gypsy horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.756, "n/Cr": 0.227, "Cr/Cr": 0.017},
                         "SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Kazakh Horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Knabstrupper', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.94, "n/Cr": 0.059, "Cr/Cr": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Kustanai', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Kyrgyz Horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Lusitano', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "Prl_Pearl": ["n/n", "n/prl", "prl/prl"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001},
                         "Prl_Pearl": {"n/n": 0.97, "n/prl": 0.029, "prl/prl": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'New Altai', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Oldenburger', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W22/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.97, "n/Cr": 0.029, "Cr/Cr": 0.001},
                         "SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.99, "W20/w": 0.004, "W22/w": 0.005, "W20/W20": 0.001}}
    }'::jsonb,
    'Selle Français', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Thoroughbred', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W3/w", "W20/w", "W5/w", "W22/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.985, "W20/w": 0.004, "W5/w": 0.005, "W22/w": 0.005, "W20/W20": 0.001}}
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
