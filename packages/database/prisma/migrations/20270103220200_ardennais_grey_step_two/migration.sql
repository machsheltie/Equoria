-- Equoria-dklvd.5 (owner rulings Q-DESK-681 A and 682 B): fewer new Ardennais are grey. The breed standard leaves grey out and
-- the registry counts are very small. This is the second and last of two small steps.
-- Only the grey weights for new horses change. The pairs the breed allows stay, so grey parents still have grey foals.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed file backend/data/breeds/Ardennais.txt. Every other key of the profile stays. A row that already
-- holds the values is skipped, so a second run writes nothing. A breed that is not in the table yet comes with the seed load,
-- with the right values. If the row's allowed pairs or weights are missing, empty or not an object, the migration stops, names
-- the breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := '{
    "Ardennais": {
      "allowedAlleles": {"G_Gray": ["g/g", "G/g", "G/G"]},
      "alleleWeights": {"G_Gray": {"g/g": 0.995, "G/g": 0.004, "G/G": 0.001}}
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
