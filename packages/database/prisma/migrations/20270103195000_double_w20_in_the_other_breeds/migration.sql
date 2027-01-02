-- Equoria-dklvd.1, with Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors): new horses of the 19 breeds
-- that were left can have two copies of W20, which adds white to the body. Six of them also get two Creams, two get two Pearls,
-- two get two leopard copies and ten get two splash genes, so every color and look a foal of these breeds can have is sold too.
-- Before, a new horse had at most one copy of each of these, and two were for foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'American Indian Horse', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1", "SW2/n", "SW2/SW2"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.92, "SW1/n": 0.049, "SW2/n": 0.03, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'American Paint Horse', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1", "SW2/n", "SW2/SW2", "SW3/n", "SW5/n", "SW6/n"],
                          "W_DominantWhite": ["w/w", "W10/w", "W22/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.835, "SW1/n": 0.0974, "SW2/n": 0.05, "SW3/n": 0.005, "SW5/n": 0.005, "SW6/n": 0.005, "SW1/SW1": 0.0026},
                         "W_DominantWhite": {"w/w": 0.941, "W10/w": 0.004, "W22/w": 0.005, "W20/w": 0.049, "W20/W20": 0.001}}
    }'::jsonb,
    'American Quarter Horse', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1", "SW2/n", "SW3/n", "SW6/n"],
                          "W_DominantWhite": ["w/w", "W10/w", "W22/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.955, "SW1/n": 0.029, "SW2/n": 0.005, "SW3/n": 0.005, "SW6/n": 0.005, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.987, "W10/w": 0.005, "W22/w": 0.005, "W20/w": 0.0024, "W20/W20": 0.0006}}
    }'::jsonb,
    'American Saddlebred', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20", "W22/w"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.97, "SW1/n": 0.029, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.99, "W20/w": 0.009, "W20/W20": 0.001}}
    }'::jsonb,
    'American Warmblood', '{
      "allowedAlleles": {"LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1", "SW2/n", "SW2/SW2"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20", "W22/w"]},
      "alleleWeights": {"LP_LeopardComplex": {"lp/lp": 0.995, "LP/lp": 0.004, "LP/LP": 0.001},
                         "SW_SplashWhite": {"n/n": 0.93, "SW1/n": 0.049, "SW2/n": 0.02, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.992, "W20/w": 0.0032, "W22/w": 0.004, "W20/W20": 0.0008}}
    }'::jsonb,
    'Arabian', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W3/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.9733, "W3/w": 0.002, "W20/w": 0.0237, "W20/W20": 0.001}}
    }'::jsonb,
    'Clydesdale', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.99, "W20/w": 0.009, "W20/W20": 0.001}}
    }'::jsonb,
    'Finnhorse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.97, "n/Cr": 0.029, "Cr/Cr": 0.001},
                         "SW_SplashWhite": {"n/n": 0.97, "SW1/n": 0.029, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Hanoverian horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Lipizzan', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "SW_SplashWhite": ["n/n", "SW2/n", "SW2/SW2"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001},
                         "SW_SplashWhite": {"n/n": 0.995, "SW2/n": 0.004, "SW2/SW2": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Menorquín horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Mustang', '{
      "allowedAlleles": {"Prl_Pearl": ["n/n", "n/prl", "prl/prl"],
                          "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001},
                         "LP_LeopardComplex": {"lp/lp": 0.97, "LP/lp": 0.029, "LP/LP": 0.001},
                         "SW_SplashWhite": {"n/n": 0.98, "SW1/n": 0.019, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Pony Of The Americas', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.88, "n/Cr": 0.1162, "Cr/Cr": 0.0038},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Quarab', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "Prl_Pearl": ["n/n", "n/prl", "prl/prl", "cr/prl"],
                          "SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1", "SW2/n", "SW3/n", "SW6/n"],
                          "W_DominantWhite": ["w/w", "W10/w", "W22/w", "W20/w", "W20/W20", "W3/w"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.89, "n/Cr": 0.1068, "Cr/Cr": 0.0032},
                         "Prl_Pearl": {"n/n": 0.995, "n/prl": 0.004, "cr/prl": 0, "prl/prl": 0.001},
                         "SW_SplashWhite": {"n/n": 0.98, "SW1/n": 0.004, "SW2/n": 0.005, "SW3/n": 0.005, "SW6/n": 0.005, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.98, "W3/w": 0.005, "W10/w": 0.005, "W22/w": 0.005, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Rocky Mountain', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Shetland pony', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Standardbred', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Tennessee Walking Horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
    }'::jsonb,
    'Vyatka horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
                          "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001},
                         "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}}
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
