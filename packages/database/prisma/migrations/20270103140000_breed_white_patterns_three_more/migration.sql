-- Equoria-4819t (owner rulings Q-DESK-969 A and chat-1230-no-foal-only-colors): Splash White 1 comes to three more breeds, where
-- a lab study found it. About 1 in 200 new horses carries it. A fifth of those have two copies, because two carriers can have a
-- foal with two.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. The splash gene gets its whole new value; every other key of a profile
-- stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the table yet
-- comes with the seed load, with the right values. If the allowed pairs or weights of a row are missing, empty or not an object,
-- the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := '{
    "Adaev": {
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001}}
    },
    "Kazakh Horse": {
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001}}
    },
    "Kustanai": {
      "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n", "SW1/SW1"]},
      "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.004, "SW1/SW1": 0.001}}
    }
  }';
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
