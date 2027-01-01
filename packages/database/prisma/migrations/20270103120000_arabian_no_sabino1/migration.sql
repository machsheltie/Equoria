-- Equoria-jik0u (owner ruling Q-DESK-760: a breed has only the colors the pure breed has). Sabino 1 comes out of the Arabian:
-- two studies tested 366 Arabians between them (186, Druml et al. 2018; 180, Avila et al. 2022; overlap unknown) and found
-- none with it. No new Arabian and no Arabian foal has it now. A Quarab keeps it through the Quarter Horse (Q-DESK-946).
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed file in backend/data/breeds. Every other key of the profile stays. A row that already holds them is
-- skipped, so a second run writes nothing. A breed that is not in the table yet comes with the seed load, with the right
-- values. If the row's profile cannot take the change, the migration stops, names the breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := '{
    "Arabian": {
      "allowedAlleles": {"SB1_Sabino1": ["n/n"]},
      "alleleWeights": {"SB1_Sabino1": {"n/n": 1}}
    }
  }';
  "broken" text;
BEGIN
  SELECT string_agg(b."name", ', ' ORDER BY b."name") INTO "broken"
  FROM "breeds" AS b JOIN jsonb_each("targets") AS target ON target.key = b."name"
  WHERE EXISTS (
    SELECT 1 FROM jsonb_each(target.value) AS section
    WHERE jsonb_typeof(b."breedGeneticProfile" -> section.key) IS DISTINCT FROM 'object'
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
