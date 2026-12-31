-- Equoria-dklvd.1 and Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; Marwari horse and Waler
-- Q-DESK-1307, North Swedish Horse Q-DESK-1308, New Forest pony, Nooitgedachter and Pónei da Terceira Q-DESK-1311): new
-- horses of 28 more breeds can have two Creams, so every color a foal of these breeds can have is sold too. Before, a new
-- horse had at most one copy, and two were for foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Kurdish horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Marwari horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Mecklenburger', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Mezen horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.974, "n/Cr": 0.025, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Morab', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.94, "n/Cr": 0.059, "Cr/Cr": 0.001}}
    }'::jsonb,
    'New Forest pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.966, "n/Cr": 0.033, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Nokota horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Nooitgedachter', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'North Swedish Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.9546, "n/Cr": 0.0444, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Novokirghiz', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Orlov Trotter', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Pintabian', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Pryor Mountain Mustang', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Pónei da Terceira', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.949, "n/Cr": 0.05, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Qatgani', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Sindhi horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.95, "n/Cr": 0.049, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Spanish Sport Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.974, "n/Cr": 0.025, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Swedish Warmblood', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.97, "n/Cr": 0.029, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Swiss Warmblood', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Timor Pony', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.953, "n/Cr": 0.046, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Tuva horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Venezuelan Criollo horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Waler', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Westphalian horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.98, "n/Cr": 0.019, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Wielkopolski', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Yushu Horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.96, "n/Cr": 0.039, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Zangersheide', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
    }'::jsonb,
    'Zweibrücker', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.995, "n/Cr": 0.004, "Cr/Cr": 0.001}}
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
