-- Equoria-bbxnj (owner ruling Q-DESK-969 A): white pattern genes that a lab study found in six breeds come to those breeds,
-- each gene on about 1 in 200 new horses and always in one copy.
--   1. Where both profile sections are proper objects, it writes only these genes. A row that already holds the values is
--      skipped, so a second run writes nothing.
--   2. Then it checks all six breeds. If one is still wrong it stops the deploy, names every faulty breed and its fault, and
--      writes nothing. It never rebuilds a broken section: that needs the whole seed file, which the command in the message
--      loads.
-- An absent breed: a new database holds only the breeds that migrations insert, listed in "addedByMigrations", and the seed
-- load brings the others later with the right values. Any other breed in the table proves that the seed load has begun; from
-- then on all six must be there. The two that migrations insert must be there as soon as the table holds anything.
-- breedsAddedByMigrations.test.mjs compares the list with the migrations. The list only names breeds; it changes none of them.
-- A name stored in another spelling (accents, capitals, outer spaces) counts as absent; the message prints its rename, which
-- keeps the id that horses point at.
-- The values equal the seed files in backend/data/breeds. Data only; no schema change. No horse row is touched, so a living
-- horse keeps its genes and its look. One statement, so it applies whole or not at all.

DO $$
DECLARE
  "splashRarely" CONSTANT jsonb := '{
    "allowedAlleles": {"SW_SplashWhite": ["n/n", "SW1/n"]},
    "alleleWeights": {"SW_SplashWhite": {"n/n": 0.995, "SW1/n": 0.005}}
  }';
  "targets" CONSTANT jsonb := jsonb_build_object(
    'American Miniature Horse', "splashRarely",
    'Arabian', '{
      "allowedAlleles": {"O_FrameOvero": ["n/n", "O/n"]},
      "alleleWeights": {"O_FrameOvero": {"n/n": 0.995, "O/n": 0.005}}
    }'::jsonb,
    'Dutch Warmblood', "splashRarely",
    'Gypsy horse', "splashRarely",
    'Oldenburger', "splashRarely",
    'Thoroughbred', '{
      "allowedAlleles": {
        "W_DominantWhite": ["w/w", "W3/w", "W20/w", "W5/w", "W22/w"],
        "O_FrameOvero": ["n/n", "O/n"]
      },
      "alleleWeights": {
        "W_DominantWhite": {"w/w": 0.985, "W20/w": 0.005, "W5/w": 0.005, "W22/w": 0.005},
        "O_FrameOvero": {"n/n": 0.995, "O/n": 0.005}
      }
    }'::jsonb
  );
  "addedByMigrations" CONSTANT jsonb := '[
    "Abaco Barb", "Altwürttemberger", "American Miniature Horse", "American Shetland Pony", "American Walking Pony",
    "Amourski", "Anadolu Pony", "Angevin horse", "Anglo-Norman horse", "AraAppaloosa", "Arabo-Friesian",
    "Argentine Polo Pony", "Australian Pony", "Australian Riding Pony", "Baixadeiro", "Bali Pony", "Barraquand horse",
    "Basuto Pony", "Batak pony", "Belarusian Harness Horse", "Belgian Riding Pony", "Bhimthadi", "Bhirum Pony",
    "Bidet horse", "British Spotted Pony", "Calabrese horse", "Camargue horse", "Camarillo White Horse", "Campeiro",
    "Campolina", "Canadian Rustic Pony", "Canadian Sport Horse", "Canadian Warmblood", "Carrossier noir du Cotentin",
    "Cauchois horse", "Cavallo Romano della Maremma Laziale", "Charentais", "Charolais horse", "Cheval Lorrain",
    "Cheval du Morvan", "Chincoteague pony", "Coffin Bay pony", "Colonial Spanish horse", "Connemara pony", "Corlay horse",
    "Croatian Warmblood", "Cuban Paso", "Cuban Trotter", "Dales Pony", "Danish Sport Pony", "Dartmoor pony", "Deliboz",
    "Dombes half-breed", "Dosanko", "Dutch Miniature", "Dülmener", "Eriskay Pony", "Esperia Pony", "Faroe pony",
    "Fell pony", "French Chaser", "French Saddle Pony", "Friesian Sporthorse", "Galician horse", "Galloway pony", "Garrano",
    "Garron", "Gayoe", "German Classic Pony", "German Riding Pony", "German Trotter", "Gotland Russ", "Guizhou Pony",
    "Guoxia", "Gypsy horse", "Hackney Pony", "Haguard horse", "Highland pony", "Hucul pony", "Indian half-bred",
    "Indonesian Racing Horse", "Irish Hobby", "Java Pony", "Karacabey horse", "Karelian pony", "Kerry Bog Pony",
    "Lac La Croix Pony", "Landais pony", "Lavradeiro", "Lijiang Pony", "Limousin horse", "Lombok horse", "Lundy Pony",
    "Manipuri pony", "Marajoara", "Mazury horse", "Merlerault", "Mezen horse", "Misaki horse", "Miyako horse", "Monchino",
    "Mongolian Horse", "Moravian Warmblood", "Namaqua Pony", "Narragansett Pacer", "Narym Pony", "Navarrin horse",
    "Neapolitan horse", "New Forest pony", "Newfoundland pony", "Nisean horse", "North American Sportpony",
    "North Swedish Horse", "Old English Black", "Orlov-Rostopchin", "Pantaneiro", "Peneia Pony", "Petiso Argentino",
    "Pindos Pony", "Piquira", "Pirinenc Català", "Polish Coldblood", "Polish Half-bred", "Poney du Logone", "Pozan",
    "Puruca", "Pónei da Terceira", "Quarter Pony", "Sable Island horse", "Sandalwood Pony", "Shandan Horse",
    "Shetland pony", "Skyros Pony", "Spanish Norman", "Spanish Sport Horse", "Strelets Arab", "Sudanese Country-Bred",
    "Sumbawa Pony", "Tibetan Pony", "Timor Pony", "Trait du Maine", "Tswana", "Turkoman horse", "Ujumqin Horse",
    "Venezuelan Criollo horse", "Welara", "Western Sudan Pony", "Yorkshire Coach Horse", "Yushu Horse"
  ]';
  "tableHoldsBreeds" CONSTANT boolean := EXISTS (SELECT 1 FROM "breeds");
  "seedLoadHasBegun" CONSTANT boolean := EXISTS (SELECT 1 FROM "breeds" WHERE NOT ("addedByMigrations" ? "name"));
  "faults" text;
  "renames" text;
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

  -- Two names are close when only accents, capitals or outer spaces differ, as in backend/seed/syncBreedGeneticProfiles.mjs.
  WITH "folded" AS (
    SELECT "names"."id", "names"."name",
      btrim(
        lower(regexp_replace(normalize("names"."name", NFD), '[\u0300-\u036f]', '', 'g')),
        E' \t\r\n\u00a0'
      ) AS "plain"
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
        WHEN "breeds"."name" IS NULL THEN CASE
          WHEN "seedLoadHasBegun" OR ("tableHoldsBreeds" AND "addedByMigrations" ? "target"."name")
            THEN 'no breed has this name' || coalesce(', but ' || "nearMatches"."rows", '')
        END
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
    LEFT JOIN "nearMatches" ON "nearMatches"."name" = "target"."name"
  ) AS "checked"
  WHERE "checked"."fault" IS NOT NULL;

  IF "faults" IS NOT NULL THEN
    RAISE EXCEPTION 'Stored breeds differ from their seed files. %. To repair: %(1) in backend, node seed/syncBreedGeneticProfiles.mjs --apply --insert-missing; (2) in packages/database, npx prisma migrate resolve --rolled-back 20261229120000_breed_white_patterns_part_three; (3) deploy again. If it stops again for a breed that no longer has a file in backend/data/breeds, repeat (2) with --applied instead of --rolled-back, then (3).',
      "faults",
      coalesce(
        'first rename the row that is spelled differently and keep its id, because horses point at it (of two rows for one breed, only the one its horses use): '
          || "renames" || ' Then ',
        ''
      );
  END IF;
END $$;
