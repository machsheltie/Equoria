-- Equoria-dklvd.2 and Equoria-dklvd.4: every Fjord horse and Konik foal is dun, whatever its parents carry.
-- Konik: owner ruling Q-DESK-1320 (2026-12-30). New Koniks are mostly mouse dun, with rare bay dun and red dun and very rare seal
-- dun, all passed on to foals.
-- Fjord horse: no owner ruling names the dun rule. It is inferred from Q-DESK-760 (2026-12-14: only colors of the pure breed
-- count) and the breed evidence: the breeding plan approves dun colors only, and all 121 tested horses had two Dun genes. New
-- Fjord horses can have two Creams, rarely: owner ruling Q-DESK-1308 B (2026-12-30).
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene named here gets its whole new value; every other key of a
-- profile stays, the forbidden pairs of other genes too. A row that already holds the values is skipped, so a second run writes
-- nothing. A breed that is not in the table yet comes with the seed load, with the right values. If a row's allowed pairs or
-- weights are missing, empty or not an object, or its forbidden pairs are missing or not an object, the migration stops, names
-- every such breed and writes nothing. An empty list of forbidden pairs is right.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Fjord horse', '{
      "allowedAlleles": {"Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"]},
      "alleleWeights": {"Cr_Cream": {"n/n": 0.92, "n/Cr": 0.0783, "Cr/Cr": 0.0017}},
      "disallowedCombinations": {"D_Dun": ["nd1/nd1", "nd1/nd2", "nd2/nd2"]}
    }'::jsonb,
    'Konik', '{
      "allowedAlleles": {"A_Agouti": ["a/a", "A/a", "A/A", "A/At", "At/At", "At/a", "A+/A+", "A+/a", "A+/A", "A+/At"]},
      "alleleWeights": {
        "A_Agouti": {"a/a": 0.9, "A/a": 0.0079, "A/A": 0.057, "A/At": 0.0288, "At/At": 0.0036, "At/a": 0.002, "A+/A": 0.0006, "A+/a": 0.0001}
      },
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
