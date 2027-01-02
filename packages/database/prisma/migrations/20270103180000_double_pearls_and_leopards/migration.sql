-- Equoria-dklvd.1, with Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; the Creams of the Criollo and
-- the Mangalarga Marchador Q-DESK-1307): new horses of 16 breeds can have two Pearls or two leopard copies, in eight of them two
-- Creams and in the Spanish Mustang two splash genes as well, so every color and look a foal of these breeds can have is sold
-- too. Before, a new horse had at most one copy, and two were for foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Azteca', '{
      "allowedAlleles": {"Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001}}
    }'::jsonb,
    'Cartujano', '{
      "allowedAlleles": {"Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Prl_Pearl": {"n/n": 0.98, "n/prl": 0.019, "prl/prl": 0.001}}
    }'::jsonb,
    'Colonial Spanish horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.772, "n/Cr": 0.2133, "Cr/Cr": 0.0147},
                        "LP_LeopardComplex": {"lp/lp": 0.9467, "LP/lp": 0.0523, "LP/LP": 0.001}}
    }'::jsonb,
    'Criollo', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9, "n/Cr": 0.0974, "Cr/Cr": 0.0026},
                        "Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001}}
    }'::jsonb,
    'Cuban Criollo', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013},
                        "Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001}}
    }'::jsonb,
    'Datong horse', '{
      "allowedAlleles": {"LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"LP_LeopardComplex": {"lp/lp": 0.97, "LP/lp": 0.029, "LP/LP": 0.001}}
    }'::jsonb,
    'Dutch Miniature', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.87, "n/Cr": 0.1255, "Cr/Cr": 0.0045},
                        "LP_LeopardComplex": {"lp/lp": 0.9765, "LP/lp": 0.0225, "LP/LP": 0.001}}
    }'::jsonb,
    'German Classic Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.7778, "n/Cr": 0.2083, "Cr/Cr": 0.0139},
                        "LP_LeopardComplex": {"lp/lp": 0.9783, "LP/lp": 0.0207, "LP/LP": 0.001}}
    }'::jsonb,
    'Mangalarga', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013},
                        "Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001}}
    }'::jsonb,
    'Mangalarga Marchador', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.93, "n/Cr": 0.0687, "Cr/Cr": 0.0013},
                        "Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001}}
    }'::jsonb,
    'Miquelon horse', '{
      "allowedAlleles": {"LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"LP_LeopardComplex": {"lp/lp": 0.98, "LP/lp": 0.019, "LP/LP": 0.001}}
    }'::jsonb,
    'Polish Half-bred', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"], "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.989, "n/Cr": 0.01, "Cr/Cr": 0.001},
                        "LP_LeopardComplex": {"lp/lp": 0.9877, "LP/lp": 0.0113, "LP/LP": 0.001}}
    }'::jsonb,
    'South German Coldblood', '{
      "allowedAlleles": {"LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"LP_LeopardComplex": {"lp/lp": 0.99, "LP/lp": 0.009, "LP/LP": 0.001}}
    }'::jsonb,
    'Spanish Mustang', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"], "LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.98, "SW1/n": 0.019, "SW1/SW1": 0.001},
                        "LP_LeopardComplex": {"lp/lp": 0.98, "LP/lp": 0.019, "LP/LP": 0.001}}
    }'::jsonb,
    'Tushetian horse', '{
      "allowedAlleles": {"LP_LeopardComplex": ["lp/lp", "LP/lp", "LP/LP"]},
      "alleleWeights": {"LP_LeopardComplex": {"lp/lp": 0.95, "LP/lp": 0.049, "LP/LP": 0.001}}
    }'::jsonb,
    'Warlander', '{
      "allowedAlleles": {"Prl_Pearl": ["n/n", "n/prl", "prl/prl"]},
      "alleleWeights": {"Prl_Pearl": {"n/n": 0.99, "n/prl": 0.009, "prl/prl": 0.001}}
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
