-- Equoria-dklvd.4 (owner rulings Q-DESK-1318, Q-DESK-1319, Q-DESK-1329 A and Q-DESK-682 B, with chat-1230-no-foal-only-colors): new
-- Nivernais are black only, sold or born. New Percherons can also be chestnut, very rarely, are bay less often, and can have two copies
-- of W20, so no color or look of the breed comes in foals only. Each breed's stored bay/black mean follows its new genes.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene and each mean named here gets its whole new value; every other key
-- of a profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the table
-- yet comes with the seed load, with the right values. If a section of a row that the change needs is missing, empty or not an object,
-- the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Nivernais', '{
      "allowedAlleles": {"E_Extension": ["E/E"], "A_Agouti": ["a/a"]},
      "alleleWeights": {"E_Extension": {"E/E": 1}, "A_Agouti": {"a/a": 1}},
      "appearanceTendencyMeans": {"bayBlackDistribution": {"value": 500, "status": "derived"}}
    }'::jsonb,
    'Percheron', '{
      "allowedAlleles": {
        "E_Extension": ["e/e", "E/e", "E/E"],
        "A_Agouti": ["a/a", "A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/a", "A+/A", "A+/At"],
        "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]
      },
      "alleleWeights": {
        "E_Extension": {"e/e": 0.0125, "E/e": 0.2875, "E/E": 0.7},
        "A_Agouti": {
          "a/a": 0.72, "A/a": 0.1901, "A/A": 0.0253, "A/At": 0.0128, "At/At": 0.0016, "At/a": 0.048, "A+/A": 0.0003, "A+/a": 0.0019
        },
        "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.004, "W20/W20": 0.001}
      },
      "appearanceTendencyMeans": {"bayBlackDistribution": {"value": 554, "status": "derived"}}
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
