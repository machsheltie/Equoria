-- Equoria-dklvd.2 (owner rulings 2026-12-30, chat-1230-no-foal-only-colors, Q-DESK-1286 and Q-DESK-1308): foals of these three
-- breeds come only in colors that are sold too. Every Fjord and Heck horse foal is dun and every Camargue foal is grey,
-- whatever its parents carry. New Fjord horses can have two Creams, which is rare.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays, the forbidden pairs of other genes too. A row that already holds the values is skipped, so a second run
-- writes nothing. A breed that is not in the table yet comes with the seed load, with the right values. If a row's allowed
-- pairs or weights are missing, empty or not an object, or its forbidden pairs are missing or not an object, the migration
-- stops, names every such breed and writes nothing. An empty list of forbidden pairs is right.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Camargue horse', '{
      "disallowedCombinations": {"G_Gray": ["g/g"]}
    }'::jsonb,
    'Fjord horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}},
      "disallowedCombinations": {"D_Dun": ["nd1/nd1", "nd1/nd2", "nd2/nd2"]}
    }'::jsonb,
    'Heck horse', '{
      "disallowedCombinations": {"D_Dun": ["nd1/nd1", "nd1/nd2", "nd2/nd2"]}
    }'::jsonb
  );
  "broken" text;
BEGIN
  SELECT string_agg(b."name", ', ' ORDER BY b."name") INTO "broken"
  FROM "breeds" AS b JOIN jsonb_each("targets") AS target ON target.key = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'disallowedCombinations') IS DISTINCT FROM 'object'
    OR EXISTS (
      SELECT 1 FROM unnest(ARRAY['allowedAlleles', 'alleleWeights']) AS "section"
      WHERE jsonb_typeof(b."breedGeneticProfile" -> "section") IS DISTINCT FROM 'object'
        OR b."breedGeneticProfile" -> "section" = '{}'::jsonb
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
