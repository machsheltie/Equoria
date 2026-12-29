-- Equoria-0nmvf (Codex 0nmvf-r1): proves that 20261228140000_breed_white_patterns_part_one reached all twenty of its breeds.
-- That migration passes over a breed whose stored profile is broken or whose name does not match, and still succeeds. This
-- one runs after it everywhere, also where it was applied long ago.
--   1. Where both profile sections are proper objects and only a ruled gene differs, it writes the ruled values again. A row
--      that already holds them is skipped, so a second run writes nothing.
--   2. Then it checks all twenty breeds. If one is still wrong it stops the deploy, names every faulty breed and its fault,
--      and writes nothing. It never rebuilds a broken section: that needs the whole seed file, which the command in the
--      message loads.
-- The values are those that hold at this point in the order: Freiberger has the gene that
-- 20261228160000_breed_white_patterns_part_two added. A later migration that changes one of these breeds runs after this one.
-- An absent breed: a new database holds only the breeds that migrations add, which include four of the twenty. The seed load
-- brings the other sixteen later with the right values. So a breed may be absent until one of those sixteen is there; from
-- then on the breeds were loaded, and an absent one is a fault: a lost row, or a name that did not match.
-- Data only; no schema change, no horse row. One statement, so it applies whole or not at all.

DO $$
DECLARE
  "w20Only" CONSTANT jsonb := '{
    "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w"]},
    "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.005}}
  }';
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Adaev', "w20Only",
    'American Miniature Horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W13/w", "W20/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.9825, "W13/w": 0.0125, "W20/w": 0.005}}
    }'::jsonb,
    'Andalusian', "w20Only",
    'Appaloosa', "w20Only",
    'Chincoteague pony', "w20Only",
    'Connemara pony', "w20Only",
    'Dutch Warmblood', "w20Only",
    'Freiberger', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W1/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.99, "W20/w": 0.005, "W1/w": 0.005}}
    }'::jsonb,
    'Gypsy horse', "w20Only",
    'Kazakh Horse', "w20Only",
    'Knabstrupper', "w20Only",
    'Kustanai', "w20Only",
    'Kyrgyz Horse', "w20Only",
    'Lusitano', "w20Only",
    'Menorquín horse', "w20Only",
    'New Altai', "w20Only",
    'Oldenburger', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W22/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.99, "W20/w": 0.005, "W22/w": 0.005}}
    }'::jsonb,
    'Percheron', "w20Only",
    'Selle Français', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w"], "TO_Tobiano": ["to/to", "TO/to"]},
      "alleleWeights": {
        "W_DominantWhite": {"w/w": 0.995, "W20/w": 0.005},
        "TO_Tobiano": {"to/to": 0.995, "TO/to": 0.005}
      }
    }'::jsonb,
    'Thoroughbred', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W3/w", "W20/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.005}}
    }'::jsonb
  );
  "addedByMigrations" CONSTANT text[] := ARRAY[
    'American Miniature Horse', 'Chincoteague pony', 'Connemara pony', 'Gypsy horse'
  ];
  "breedsWereLoaded" CONSTANT boolean := EXISTS (
    SELECT 1 FROM "breeds" WHERE ("targets" - "addedByMigrations") ? "name"
  );
  "faults" text;
BEGIN
  UPDATE "breeds"
  SET "breedGeneticProfile" = "breeds"."breedGeneticProfile" || jsonb_build_object(
    'allowedAlleles',
    ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || ("target"."ruled" -> 'allowedAlleles'),
    'alleleWeights',
    ("breeds"."breedGeneticProfile" -> 'alleleWeights') || ("target"."ruled" -> 'alleleWeights')
  )
  FROM jsonb_each("targets") AS "target" ("name", "ruled")
  WHERE "breeds"."name" = "target"."name"
    AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'allowedAlleles') = 'object'
    AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'alleleWeights') = 'object'
    AND (
      ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || ("target"."ruled" -> 'allowedAlleles')
        IS DISTINCT FROM "breeds"."breedGeneticProfile" -> 'allowedAlleles'
      OR ("breeds"."breedGeneticProfile" -> 'alleleWeights') || ("target"."ruled" -> 'alleleWeights')
        IS DISTINCT FROM "breeds"."breedGeneticProfile" -> 'alleleWeights'
    );

  SELECT string_agg("checked"."name" || ': ' || "checked"."fault", '; ' ORDER BY "checked"."name")
  INTO "faults"
  FROM (
    SELECT "target"."name",
      CASE
        WHEN "breeds"."name" IS NULL THEN CASE WHEN "breedsWereLoaded" THEN 'no breed has this name' END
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
              WHEN "section"."stored" || "section"."ruled" IS DISTINCT FROM "section"."stored"
                THEN "section"."label" || ' does not hold the ruled values'
            END,
            ', ' ORDER BY "section"."label"
          )
          FROM (VALUES
            ('allowedAlleles', "breeds"."breedGeneticProfile" -> 'allowedAlleles', "target"."ruled" -> 'allowedAlleles'),
            ('alleleWeights', "breeds"."breedGeneticProfile" -> 'alleleWeights', "target"."ruled" -> 'alleleWeights')
          ) AS "section" ("label", "stored", "ruled")
        )
      END AS "fault"
    FROM jsonb_each("targets") AS "target" ("name", "ruled")
    LEFT JOIN "breeds" ON "breeds"."name" = "target"."name"
  ) AS "checked"
  WHERE "checked"."fault" IS NOT NULL;

  IF "faults" IS NOT NULL THEN
    RAISE EXCEPTION 'Stored breeds differ from their seed files. %. To repair: (1) in backend, node seed/syncBreedGeneticProfiles.mjs --apply --insert-missing; (2) in packages/database, npx prisma migrate resolve --rolled-back 20261228170000_breed_white_patterns_are_complete; (3) deploy again.', "faults";
  END IF;
END $$;
