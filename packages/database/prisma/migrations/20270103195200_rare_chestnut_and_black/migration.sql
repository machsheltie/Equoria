-- Equoria-dklvd.2 (owner ruling Q-DESK-1327, with chat-1230-no-foal-only-colors): new horses of eight breeds can have the chestnut or the
-- black that only their foals could have, very rarely. The stored bay/black mean of the Yorkshire Coach Horse follows its new genes.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene and the mean named here gets its whole new value; every other key
-- of a profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed that is not in the table
-- yet comes with the seed load, with the right values. If a section of a row that the change needs is missing, empty or not an object,
-- the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Auvergne', '{
      "allowedAlleles": {"E_Extension": ["E/e", "E/E", "e/e"], "A_Agouti": ["A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/A", "A+/a", "A+/At", "a/a"]},
      "alleleWeights": {
        "E_Extension": {"E/e": 0.375, "E/E": 0.62, "e/e": 0.005},
        "A_Agouti": {"A/a": 0.3703, "A/A": 0.3341, "A/At": 0.1688, "At/At": 0.0211, "At/a": 0.0935, "A+/A": 0.0034, "A+/a": 0.0038, "a/a": 0.005}
      }
    }'::jsonb,
    'Bardigiano', '{
      "allowedAlleles": {"E_Extension": ["E/e", "E/E", "e/e"]},
      "alleleWeights": {
        "E_Extension": {"E/e": 0.375, "E/E": 0.62, "e/e": 0.005}
      }
    }'::jsonb,
    'Burguete horse', '{
      "allowedAlleles": {"A_Agouti": ["A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/a", "A+/A", "A+/At", "a/a"]},
      "alleleWeights": {
        "A_Agouti": {"A/a": 0.4432, "A/A": 0.2758, "A/At": 0.1393, "At/At": 0.0174, "At/a": 0.1119, "A+/A": 0.0028, "A+/a": 0.0046, "a/a": 0.005}
      }
    }'::jsonb,
    'Castillonnais', '{
      "allowedAlleles": {"E_Extension": ["e/e", "E/e", "E/E"], "A_Agouti": ["a/a", "A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/a", "A+/A", "A+/At"]},
      "alleleWeights": {
        "E_Extension": {"E/e": 0.3764, "E/E": 0.6186, "e/e": 0.005},
        "A_Agouti": {"A/a": 0.394, "A/A": 0.3152, "A/At": 0.1592, "At/At": 0.0199, "At/a": 0.0995, "A+/A": 0.0032, "A+/a": 0.004, "a/a": 0.005}
      }
    }'::jsonb,
    'Exmoor pony', '{
      "allowedAlleles": {"E_Extension": ["E/e", "E/E", "e/e"], "A_Agouti": ["A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/A", "A+/a", "A+/At", "a/a"]},
      "alleleWeights": {
        "E_Extension": {"E/e": 0.095, "E/E": 0.9, "e/e": 0.005},
        "A_Agouti": {"A/a": 0.0788, "A/A": 0.5673, "A/At": 0.2866, "At/At": 0.0358, "At/a": 0.0199, "A+/A": 0.0058, "A+/a": 0.0008, "a/a": 0.005}
      }
    }'::jsonb,
    'Sanfratellano', '{
      "allowedAlleles": {"E_Extension": ["e/e", "E/e", "E/E"]},
      "alleleWeights": {
        "E_Extension": {"e/e": 0.005, "E/e": 0.245, "E/E": 0.75}
      }
    }'::jsonb,
    'Vlaamperd', '{
      "allowedAlleles": {"E_Extension": ["e/e", "E/e", "E/E"]},
      "alleleWeights": {
        "E_Extension": {"e/e": 0.005, "E/e": 0.195, "E/E": 0.8}
      }
    }'::jsonb,
    'Yorkshire Coach Horse', '{
      "allowedAlleles": {"A_Agouti": ["A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/A", "A+/a", "A+/At", "a/a"]},
      "alleleWeights": {
        "A_Agouti": {"A/a": 0.4925, "At/a": 0.1244, "A/A": 0.2364, "A/At": 0.1194, "At/At": 0.0149, "A+/A": 0.0024, "A+/a": 0.005, "a/a": 0.005}
      },
      "appearanceTendencyMeans": {"bayBlackDistribution": {"value": 533, "status": "derived"}}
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
