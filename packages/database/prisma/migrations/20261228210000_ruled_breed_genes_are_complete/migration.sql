-- Equoria-0nmvf (Codex 0nmvf-r1) and Equoria-nmnbp (Codex nmnbp-r1): proves that the ruled genes reached all 25 of their
-- breeds: those of 20261228120000_breed_gene_moves_to_its_breeds, 20261228140000_breed_white_patterns_part_one and
-- 20261228160000_breed_white_patterns_part_two. Those migrations pass over a breed whose stored profile is broken or whose
-- name does not match, and the checks in 20261228150000 and 20261228160000 pass over a partly filled database. This one runs
-- after them everywhere, also where they were applied long ago.
--   1. Where both profile sections are proper objects and only a ruled gene differs, it writes the ruled values again. A row
--      that already holds them is skipped, so a second run writes nothing.
--   2. Then it checks all 25 breeds. If one is still wrong it stops the deploy, names every faulty breed and its fault, and
--      writes nothing. It never rebuilds a broken section: that needs the whole seed file, which the command in the message
--      loads.
-- The values are those that hold at this point in the order. A later migration that changes one of these breeds runs after
-- this one.
-- An absent breed: a new database holds only the breeds that migrations insert, listed in "addedByMigrations", and the seed
-- load brings the others later with the right values. Any other breed in the table proves that the seed load has begun; from
-- then on every one of the 25 must be there. The four that migrations insert must be there as soon as the table holds
-- anything. SQL cannot read the other migrations, so breedsAddedByMigrations.test.mjs compares the list with them and fails
-- when it misses a breed. The list only names breeds; it changes none of them.
-- A name stored in another spelling (accents, capitals, spaces, invisible characters) counts as absent.
-- The seed command refuses to add a second breed of nearly the same name, so the message names the row and prints its rename,
-- which keeps the id that horses point at.
-- Where the right name and another spelling are both stored, horses of the second row would keep breeding from its old genes.
-- That is a fault too: the message prints the steps that move everything to the right row and delete the other.
-- Limit: the seed command cannot bring back a breed whose seed file a later ruling removed or renamed. The last sentence of
-- the message is for that case: the command has by then put every breed that still has a file right, so this migration may be
-- marked as applied. A new database never needs that.
-- Data only; no schema change, no horse row. One statement, so it applies whole or not at all.

DO $$
DECLARE
  "w20Only" CONSTANT jsonb := '{
    "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w"]},
    "alleleWeights": {"W_DominantWhite": {"w/w": 0.995, "W20/w": 0.005}}
  }';
  "brindleRarely" CONSTANT jsonb := '{
    "allowedAlleles": {"BR1_Brindle1": ["n/n", "br1/n"]},
    "alleleWeights": {"BR1_Brindle1": {"n/n": 0.995, "br1/n": 0.005}}
  }';
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Adaev', "w20Only",
    'American Miniature Horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W13/w", "W20/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.9825, "W13/w": 0.0125, "W20/w": 0.005}}
    }'::jsonb,
    'American Paint Horse', "brindleRarely",
    'American Quarter Horse', "brindleRarely",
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
    'Icelandic horse', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W8/w", "W21/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.99, "W8/w": 0.005, "W21/w": 0.005}}
    }'::jsonb,
    'Kazakh Horse', "w20Only",
    'Knabstrupper', "w20Only",
    'Kustanai', "w20Only",
    'Kyrgyz Horse', "w20Only",
    'Lusitano', "w20Only",
    'Menorquín horse', "w20Only",
    'New Altai', "w20Only",
    'Noriker horse', '{
      "allowedAlleles": {"BR1_Brindle1": ["n/n"]},
      "alleleWeights": {"BR1_Brindle1": {"n/n": 1}}
    }'::jsonb,
    'Oldenburger', '{
      "allowedAlleles": {"W_DominantWhite": ["w/w", "W20/w", "W22/w"]},
      "alleleWeights": {"W_DominantWhite": {"w/w": 0.99, "W20/w": 0.005, "W22/w": 0.005}}
    }'::jsonb,
    'Percheron', "w20Only",
    'Quarab', "brindleRarely",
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
  "merges" text;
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
  -- One transaction: it locks the extra row, or a horse born meanwhile would lose its breed; then one UPDATE for every table
  -- that points at a breed; then the row goes. %1$s is the row to keep, %2$s the extra one. The text is breedMergeSql in the
  -- same seed command, kept alike by the same suite.
  "moves" AS (
    SELECT 'BEGIN; SELECT "id" FROM "breeds" WHERE "id" = %2$s FOR UPDATE; ' || coalesce(string_agg(
      format('UPDATE %s SET %I = %%1$s WHERE %I = %%2$s; ', "key"."conrelid"::regclass, "column"."attname", "column"."attname"),
      '' ORDER BY "key"."conrelid"::regclass::text, "column"."attname"
    ), '') || 'DELETE FROM "breeds" WHERE "id" = %2$s; COMMIT;' AS "template"
    FROM "pg_constraint" AS "key"
    JOIN "pg_attribute" AS "column" ON "column"."attrelid" = "key"."conrelid" AND "column"."attnum" = "key"."conkey"[1]
    WHERE "key"."contype" = 'f' AND "key"."confrelid" = '"breeds"'::regclass
  ),
  "nearMatches" AS (
    SELECT "wanted"."name",
      string_agg(format('row %s is named %L', "stored"."id", "stored"."name"), ' and ' ORDER BY "stored"."id") AS "rows",
      string_agg(
        format('UPDATE "breeds" SET "name" = %L WHERE "id" = %s;', "wanted"."name", "stored"."id"),
        ' ' ORDER BY "stored"."id"
      ) AS "renames",
      string_agg(format("moves"."template", "kept"."id", "stored"."id"), ' ' ORDER BY "stored"."id") AS "merges"
    FROM "folded" AS "wanted"
    CROSS JOIN "moves"
    JOIN "folded" AS "stored" ON "stored"."plain" = "wanted"."plain" AND "stored"."id" IS NOT NULL
      AND "stored"."name" <> "wanted"."name"
    LEFT JOIN "breeds" AS "kept" ON "kept"."name" = "wanted"."name"
    WHERE "wanted"."id" IS NULL
    GROUP BY "wanted"."name"
  )
  SELECT
    string_agg("checked"."name" || ': ' || "checked"."fault", '; ' ORDER BY "checked"."name"),
    string_agg("checked"."renames", ' ' ORDER BY "checked"."name"),
    string_agg("checked"."merges", ' ' ORDER BY "checked"."name")
  INTO "faults", "renames", "merges"
  FROM (
    SELECT "target"."name",
      CASE WHEN "breeds"."name" IS NULL THEN "nearMatches"."renames" END AS "renames",
      CASE WHEN "breeds"."name" IS NOT NULL THEN "nearMatches"."merges" END AS "merges",
      nullif(concat_ws(', ', CASE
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
      END, CASE
        WHEN "breeds"."name" IS NOT NULL
          THEN 'the breed is also stored under another spelling: ' || "nearMatches"."rows"
      END), '') AS "fault"
    FROM jsonb_each("targets") AS "target" ("name", "ruled")
    LEFT JOIN "breeds" ON "breeds"."name" = "target"."name"
    LEFT JOIN "nearMatches" ON "nearMatches"."name" = "target"."name"
  ) AS "checked"
  WHERE "checked"."fault" IS NOT NULL;

  IF "faults" IS NOT NULL THEN
    RAISE EXCEPTION 'Stored breeds differ from their seed files. %. To repair: %(1) in backend, node seed/syncBreedGeneticProfiles.mjs --apply --insert-missing; (2) in packages/database, npx prisma migrate resolve --rolled-back 20261228210000_ruled_breed_genes_are_complete; (3) deploy again. If it stops again for a breed that no longer has a file in backend/data/breeds, repeat (2) with --applied instead of --rolled-back, then (3).',
      "faults",
      coalesce(
        'first ' || nullif(concat_ws(' Also ',
          'rename the row that is spelled differently and keep its id, because horses point at it (of two rows for one breed, only the one its horses use): '
            || "renames",
          'move everything from the extra row to the row with the right name and delete the extra row (if a line is refused, the whole step is undone: ask before going on): '
            || "merges"
        ), '') || ' Then ',
        ''
      );
  END IF;
END $$;
