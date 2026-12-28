-- Equoria-nmnbp (Codex nmnbp-r1): proves that 20261228120000_breed_gene_moves_to_its_breeds reached all four of its breeds.
-- That migration passes over a breed whose stored profile is broken and still succeeds. This one runs after it everywhere,
-- also where it was applied long ago.
--   1. Where both profile sections are proper objects and only this gene differs, it writes the same ruled values again.
--   2. Then it checks all four breeds. If one is still wrong it stops, names every faulty breed and its fault, and writes
--      nothing. It never rebuilds a broken section: that needs the whole seed file, which the command in the message loads.
-- An absent breed: a new database holds only the breeds that migrations add, and the seed load brings these four later with
-- the right values, so there is nothing to check. Once any of the four, or the Thoroughbred (it only ever comes from the
-- seed load), is there, the breeds were loaded, and an absent one is a fault: a lost row, or a name the move did not match.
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

  SELECT string_agg("checked"."name" || ': ' || "checked"."fault", '; ' ORDER BY "checked"."name")
  INTO "faults"
  FROM (
    SELECT "target"."name",
      CASE
        WHEN "breeds"."name" IS NULL THEN 'no breed has this name'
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
  ) AS "checked"
  WHERE "checked"."fault" IS NOT NULL;

  IF "faults" IS NOT NULL THEN
    RAISE EXCEPTION 'Stored breeds differ from their seed files. %. To repair: (1) in backend, node seed/syncBreedGeneticProfiles.mjs --apply --insert-missing; (2) in packages/database, npx prisma migrate resolve --rolled-back 20261228150000_breed_gene_move_is_complete; (3) deploy again.', "faults";
  END IF;
END $$;
