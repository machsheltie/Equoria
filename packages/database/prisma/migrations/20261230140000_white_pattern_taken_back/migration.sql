-- Equoria-bbxnj (owner ruling Q-DESK-1301 A, 2026-12-30): frame comes out of the Arabian until a named, registered Arabian with
-- it is found. The first version of 20261229120000 gave it to 1 new Arabian in 200; no new Arabian and no Arabian foal has it
-- now. That file no longer gives it, so this one matters only to a database that ran the first version: Prisma does not run an
-- applied migration again. Everywhere else the row already holds these values and nothing is written.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed file in backend/data/breeds. Every other key of the profile stays. A row that already holds them is
-- skipped, so a second run writes nothing. A breed that is not in the table yet comes with the seed load, with the right
-- values. If the row's profile cannot take the change, the migration stops, names the breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := '{
    "Arabian": {
      "allowedAlleles": {"O_FrameOvero": ["n/n"]},
      "alleleWeights": {"O_FrameOvero": {"n/n": 1}}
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
