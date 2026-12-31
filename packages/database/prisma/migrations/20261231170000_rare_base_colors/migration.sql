-- Equoria-dklvd.3 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; Q-DESK-1309, Q-DESK-1310, Q-DESK-1286): every
-- color a foal of these nine breeds can have is sold too. New horses can be black in the Angevin horse and the Skyros Pony, chestnut in
-- the Nonius and the Orlov-Rostopchin, colored in the Camarillo White Horse, and can have two splash genes in the Aegidienberger,
-- the Falabella, the Icelandic horse and the Trakehner. All of these are rare.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the
-- table yet comes with the seed load, with the right values. If a row's allowed pairs or weights are missing, empty or not an
-- object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Aegidienberger', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.97, "SW1/n": 0.029, "SW1/SW1": 0.001}}
    }'::jsonb,
    'Angevin horse', '{
      "allowedAlleles": {"A_Agouti": ["A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/A", "A+/a", "A+/At", "a/a"]},
      "alleleWeights": {"A_Agouti": {"A/a": 0.394, "A/A": 0.3152, "A/At": 0.1592, "At/At": 0.0199, "At/a": 0.0995, "A+/A": 0.0032, "A+/a": 0.004, "a/a": 0.005}}
    }'::jsonb,
    'Camarillo White Horse', '{
      "allowedAlleles": {"W_DominantWhite": ["W4/w", "w/w"]},
      "alleleWeights": {"W_DominantWhite": {"W4/w": 0.995, "w/w": 0.005}}
    }'::jsonb,
    'Falabella', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.98, "SW1/n": 0.019, "SW1/SW1": 0.001}}
    }'::jsonb,
    'Icelandic horse', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.95, "SW1/n": 0.049, "SW1/SW1": 0.001}}
    }'::jsonb,
    'Nonius', '{
      "allowedAlleles": {"E_Extension": ["e/e", "E/e", "E/E"]},
      "alleleWeights": {"E_Extension": {"e/e": 0.005, "E/e": 0.245, "E/E": 0.75}}
    }'::jsonb,
    'Orlov-Rostopchin', '{
      "allowedAlleles": {"E_Extension": ["E/E", "E/e", "e/e"]},
      "alleleWeights": {"E_Extension": {"E/E": 0.95, "E/e": 0.045, "e/e": 0.005}}
    }'::jsonb,
    'Skyros Pony', '{
      "allowedAlleles": {"A_Agouti": ["A/a", "At/a", "A+/A+", "A+/A", "A+/a", "A+/At", "a/a"]},
      "alleleWeights": {"A_Agouti": {"A/a": 0.788, "At/a": 0.199, "A+/a": 0.008, "a/a": 0.005}}
    }'::jsonb,
    'Trakehner', '{
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001}}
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
