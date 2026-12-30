-- Equoria-nmnbp (Codex nmnbp-r1): proves that 20261228120000_breed_gene_moves_to_its_breeds reached all four of its breeds.
-- That migration passes over a breed whose stored profile is broken and still succeeds. This one runs after it everywhere,
-- also where it was applied long ago.
--   1. Where both profile sections are proper objects and only this gene differs, it writes the same ruled values again.
--   2. Then it checks all four breeds. If one is still wrong it stops, names every faulty breed and its fault, and writes
--      nothing. It never rebuilds a broken section: that needs the whole seed file, which the command in the message loads.
-- An absent breed: a new database holds only the breeds that migrations add, and the seed load brings these four later with
-- the right values, so there is nothing to check. Once any of the four, or the Thoroughbred (it only ever comes from the
-- seed load), is there, the breeds were loaded, and an absent one is a fault: a lost row, or a name the move did not match.
-- A name stored in another spelling (accents, capitals, spaces, invisible characters) counts as absent.
-- The seed command refuses to add a second breed of nearly the same name, so the message names the row and prints its rename,
-- which keeps the id that horses point at.
-- When the right name and another spelling are both stored, this one passes, and 20261228210000 behind it stops.
-- Data only; no schema change, no horse row. It reads and writes this one gene, so changes to other genes do not matter to
-- it. One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := '{
    "Noriker horse": {"pairs": ["n/n"], "weights": {"n/n": 1}},
    "American Quarter Horse": {"pairs": ["n/n", "br1/n"], "weights": {"n/n": 0.995, "br1/n": 0.005}},
    "American Paint Horse": {"pairs": ["n/n", "br1/n"], "weights": {"n/n": 0.995, "br1/n": 0.005}},
    "Quarab": {"pairs": ["n/n", "br1/n"], "weights": {"n/n": 0.995, "br1/n": 0.005}}
  }';
  "faults" text;
  "renames" text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "breeds" WHERE "targets" ? "name" OR "name" = 'Thoroughbred') THEN
    RETURN;
  END IF;

  UPDATE "breeds"
  SET "breedGeneticProfile" = "breeds"."breedGeneticProfile" || jsonb_build_object(
    'allowedAlleles',
    ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || jsonb_build_object('BR1_Brindle1', "target"."gene" -> 'pairs'),
    'alleleWeights',
    ("breeds"."breedGeneticProfile" -> 'alleleWeights') || jsonb_build_object('BR1_Brindle1', "target"."gene" -> 'weights')
  )
  FROM jsonb_each("targets") AS "target" ("name", "gene")
  WHERE "breeds"."name" = "target"."name"
    AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'allowedAlleles') = 'object'
    AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'alleleWeights') = 'object'
    AND (
      "breeds"."breedGeneticProfile" #> '{allowedAlleles,BR1_Brindle1}' IS DISTINCT FROM "target"."gene" -> 'pairs'
      OR "breeds"."breedGeneticProfile" #> '{alleleWeights,BR1_Brindle1}' IS DISTINCT FROM "target"."gene" -> 'weights'
    );

  -- Two names are the same breed when only accents, capitals, spaces or invisible characters differ. The rule is
  -- foldBreedNameSql in backend/seed/syncBreedGeneticProfiles.mjs; breedNameSpelling.integration.test.mjs keeps the two alike.
  WITH "folded" AS (
    SELECT "names"."id", "names"."name",
      lower(regexp_replace(normalize("names"."name", NFD), '[\u0001-\u0020\u007f-\u00a0\u00ad\u0300-\u036f\u0600-\u0605\u061c\u06dd\u070f\u0890-\u0891\u08e2\u115f-\u1160\u1680\u17b4-\u17b5\u180b-\u180f\u1ab0-\u1aff\u1dc0-\u1dff\u2000-\u200f\u2028-\u202f\u205f-\u206f\u20d0-\u20ff\u2800\u3000\u3164\ufe00-\ufe0f\ufe20-\ufe2f\ufeff\uffa0\ufff0-\ufffb\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]', '', 'g')) AS "plain"
    FROM (
      SELECT "breeds"."id", "breeds"."name" FROM "breeds"
      UNION ALL
      SELECT NULL, "target"."name" FROM jsonb_object_keys("targets") AS "target" ("name")
    ) AS "names"
  ),
  "nearMatches" AS (
    SELECT "wanted"."name",
      string_agg(format('row %s is named %L', "stored"."id", "stored"."name"), ' and ' ORDER BY "stored"."id") AS "rows",
      string_agg(
        format('UPDATE "breeds" SET "name" = %L WHERE "id" = %s;', "wanted"."name", "stored"."id"),
        ' ' ORDER BY "stored"."id"
      ) AS "renames"
    FROM "folded" AS "wanted"
    JOIN "folded" AS "stored" ON "stored"."plain" = "wanted"."plain" AND "stored"."id" IS NOT NULL
    WHERE "wanted"."id" IS NULL
    GROUP BY "wanted"."name"
  )
  SELECT
    string_agg("checked"."name" || ': ' || "checked"."fault", '; ' ORDER BY "checked"."name"),
    string_agg("checked"."renames", ' ' ORDER BY "checked"."name")
  INTO "faults", "renames"
  FROM (
    SELECT "target"."name",
      CASE WHEN "breeds"."name" IS NULL THEN "nearMatches"."renames" END AS "renames",
      CASE
        WHEN "breeds"."name" IS NULL THEN 'no breed has this name' || coalesce(', but ' || "nearMatches"."rows", '')
        WHEN "breeds"."breedGeneticProfile" IS NULL THEN 'the profile is missing'
        WHEN jsonb_typeof("breeds"."breedGeneticProfile") <> 'object'
          THEN 'the profile is ' || jsonb_typeof("breeds"."breedGeneticProfile") || ', not an object'
        ELSE (
          -- NULL when nothing is wrong.
          SELECT string_agg(
            CASE
              WHEN "section"."stored" IS NULL THEN "section"."label" || ' is missing'
              WHEN jsonb_typeof("section"."stored") <> 'object'
                THEN "section"."label" || ' is ' || jsonb_typeof("section"."stored") || ', not an object'
              WHEN "section"."stored" -> 'BR1_Brindle1' IS DISTINCT FROM "section"."wanted"
                THEN "section"."label" || ' does not hold the ruled BR1_Brindle1 values'
            END,
            ', ' ORDER BY "section"."label"
          )
          FROM (VALUES
            ('allowedAlleles', "breeds"."breedGeneticProfile" -> 'allowedAlleles', "target"."gene" -> 'pairs'),
            ('alleleWeights', "breeds"."breedGeneticProfile" -> 'alleleWeights', "target"."gene" -> 'weights')
          ) AS "section" ("label", "stored", "wanted")
        )
      END AS "fault"
    FROM jsonb_each("targets") AS "target" ("name", "gene")
    LEFT JOIN "breeds" ON "breeds"."name" = "target"."name"
    LEFT JOIN "nearMatches" ON "nearMatches"."name" = "target"."name"
  ) AS "checked"
  WHERE "checked"."fault" IS NOT NULL;

  IF "faults" IS NOT NULL THEN
    RAISE EXCEPTION 'Stored breeds differ from their seed files. %. To repair: %(1) in backend, node seed/syncBreedGeneticProfiles.mjs --apply --insert-missing; (2) in packages/database, npx prisma migrate resolve --rolled-back 20261228150000_breed_gene_move_is_complete; (3) deploy again.',
      "faults",
      coalesce(
        'first rename the row that is spelled differently and keep its id, because horses point at it (of two rows for one breed, only the one its horses use): '
          || "renames" || ' Then ',
        ''
      );
  END IF;
END $$;
