-- Equoria-bbxnj (owner ruling Q-DESK-969 A): white pattern genes that a lab study found in horses of the breed come to five
-- breeds, each gene on about 1 in 200 new horses and always in one copy. The Arabian is the sixth breed here: Q-DESK-1301 A
-- (2026-12-30) took its gene back, so this writes and checks that it has none. The first version of this file gave it the gene;
-- 20261230140000 takes it out of a database that ran that version.
--   1. Where both profile sections are proper objects and not empty, it writes only these genes. A row that already holds the
--      values is skipped, so a second run writes nothing.
--   2. Then it checks all six breeds. If one is still wrong it stops the deploy, names every faulty breed and its fault, and
--      writes nothing. It never rebuilds a broken section: that needs the whole seed file, which the command in the message
--      loads.
-- It judges what a deploy can see without the seed file: a section that is missing, of the wrong type or empty, a gene in
-- either section without weights or with weights that the game cannot use (new horses would all get one pair, the wrong
-- shares, or a pair that the game misreads), one of the 19 genes that every horse gets missing from either section, and a ban
-- on a pair that the ruled weights give (the game would leave that pair out and give the others too often). Any other gene that
-- is in neither section passes: the game does not give it, so there is nothing to judge.
-- Any other difference from the seed file is found by the dry run of the seed command after the deploy.
-- An absent breed: a new database holds only the breeds that migrations insert, listed in "addedByMigrations", and the seed
-- load brings the others later with the right values. Any other breed in the table proves that the seed load has begun; from
-- then on all six must be there. The two that migrations insert must be there as soon as the table holds anything.
-- breedsAddedByMigrations.test.mjs compares the list with the migrations. The list only names breeds; it changes none of them.
-- A name stored in another spelling (accents, capitals, spaces, invisible characters) counts as absent;
-- the message prints its rename, which keeps the id that horses point at. Where the right name and another spelling are both stored, horses of the second row would keep
-- breeding from its old genes. That is a fault too: the message prints the steps that move everything to the right row and
-- delete the other.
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
      "allowedAlleles": {"O_FrameOvero": ["n/n"]},
      "alleleWeights": {"O_FrameOvero": {"n/n": 1}}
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
  -- The pairs that no horse gets, whatever its breed: lethalCombinations in allelePairRules.mjs when this was written.
  "neverBorn" CONSTANT jsonb := '{
    "O_FrameOvero": [
      "O/O"
    ],
    "W_DominantWhite": [
      "W1/W1", "W3/W3", "W5/W5", "W8/W8", "W10/W10", "W13/W13", "W21/W21", "W22/W22", "W1/W3", "W1/W4", "W1/W5", "W1/W8",
      "W1/W10", "W1/W13", "W1/W21", "W1/W22", "W3/W4", "W3/W5", "W3/W8", "W10/W3", "W13/W3", "W21/W3", "W22/W3", "W4/W5",
      "W4/W8", "W10/W4", "W13/W4", "W21/W4", "W22/W4", "W5/W8", "W10/W5", "W13/W5", "W21/W5", "W22/W5", "W10/W8", "W13/W8",
      "W21/W8", "W22/W8", "W10/W13", "W10/W21", "W10/W22", "W13/W21", "W13/W22", "W21/W22"
    ],
    "SW_SplashWhite": [
      "SW3/SW3", "SW4/SW4", "SW5/SW5", "SW6/SW6", "SW7/SW7", "SW8/SW8", "SW9/SW9", "SW10/SW10", "SW1/SW8", "SW1/SW9",
      "SW3/SW5", "SW3/SW6", "SW3/SW7", "SW3/SW8", "SW3/SW9", "SW5/SW6", "SW5/SW7", "SW5/SW8", "SW5/SW9", "SW6/SW7",
      "SW6/SW8", "SW6/SW9", "SW7/SW8", "SW7/SW9", "SW8/SW9", "SW2/SW4", "SW10/SW2", "SW10/SW4"
    ],
    "EDXW": [
      "EDXW2/EDXW2"
    ]
  }';
  -- The genes that every new horse gets, listed for its breed or not: coreLoci in genotypeGenerationService.mjs. Without weights
  -- they all get one pair, so both sections must name each of these. The game gives any other gene only where the breed lists it
  -- in allowedAlleles. breedWhitePatternsGeneLists.test.mjs compares this list, "neverBorn", "readable" and
  -- "misreadOrder" with the game.
  "alwaysGiven" CONSTANT jsonb := '[
    "E_Extension", "A_Agouti", "Cr_Cream", "D_Dun", "Z_Silver", "Ch_Champagne", "G_Gray", "Rn_Roan", "W_DominantWhite",
    "TO_Tobiano", "O_FrameOvero", "SB1_Sabino1", "SW_SplashWhite", "LP_LeopardComplex", "PATN1_Pattern1", "EDXW",
    "MFSD12_Mushroom", "Prl_Pearl", "BR1_Brindle1"
  ]';
  -- The allele names that the game reads right in every pair (isKnownLegacyPair in legacyColorGenotypeConversion.mjs, and the
  -- readers of phenotypeCalculationService.mjs and coatColorNaming.mjs). A gene that is not here may have any names.
  "readable" CONSTANT jsonb := '{
    "E_Extension": ["E", "e"],
    "A_Agouti": ["A+", "A", "At", "a"],
    "Cr_Cream": ["n", "N", "Cr"],
    "D_Dun": ["D", "nd1", "nd2"],
    "Z_Silver": ["n", "N", "Z"],
    "Ch_Champagne": ["n", "N", "Ch"],
    "G_Gray": ["g", "G"],
    "Rn_Roan": ["rn", "Rn"],
    "W_DominantWhite": [
      "w", "W", "W1", "W3", "W4", "W5", "W8", "W10", "W13", "W15", "W17", "W19", "W20", "W21", "W22", "W30", "W31", "W32",
      "W35", "W37"
    ],
    "TO_Tobiano": ["to", "TO"],
    "O_FrameOvero": ["n", "O"],
    "SB1_Sabino1": ["n", "SB1"],
    "SW_SplashWhite": ["n", "SW", "SW1", "SW2", "SW3", "SW4", "SW5", "SW6", "SW7", "SW8", "SW9", "SW10"],
    "LP_LeopardComplex": ["lp", "LP"],
    "PATN1_Pattern1": ["patn1", "PATN1"],
    "EDXW": ["n", "EDXW1", "EDXW2", "EDXW3"],
    "MFSD12_Mushroom": ["n", "N", "M"],
    "Prl_Pearl": ["n", "N", "prl", "cr"],
    "Sdp_Snowdrop": ["n", "N", "sdp"],
    "Sun_Sunshine": ["n", "N", "sun"],
    "BR1_Brindle1": ["n", "br1", "BR1"]
  }';
  -- Pairs that the game reads in one order only: it takes them for a horse without the gene. Every other pair may stand either
  -- way round, and the seed files hold some of both.
  "misreadOrder" CONSTANT jsonb :=
    '{"G_Gray": "g/G", "Rn_Roan": "rn/Rn", "TO_Tobiano": "to/TO", "O_FrameOvero": "n/O", "SB1_Sabino1": "n/SB1"}';
  "tableHoldsBreeds" CONSTANT boolean := EXISTS (SELECT 1 FROM "breeds");
  "seedLoadHasBegun" CONSTANT boolean := EXISTS (SELECT 1 FROM "breeds" WHERE NOT ("addedByMigrations" ? "name"));
  "judged" record;
  "geneName" text;
  "pairs" jsonb;
  "weights" jsonb;
  "hasList" boolean;
  "geneFault" text;
  "geneFaults" jsonb := '{}';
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
    AND "breeds"."breedGeneticProfile" -> 'allowedAlleles' <> '{}'
    AND "breeds"."breedGeneticProfile" -> 'alleleWeights' <> '{}'
    AND (
      ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || ("target"."ruled" -> 'allowedAlleles')
        IS DISTINCT FROM "breeds"."breedGeneticProfile" -> 'allowedAlleles'
      OR ("breeds"."breedGeneticProfile" -> 'alleleWeights') || ("target"."ruled" -> 'alleleWeights')
        IS DISTINCT FROM "breeds"."breedGeneticProfile" -> 'alleleWeights'
    );

  -- Every gene of the six breeds, whichever section names it, and every gene that all horses get. Only where both sections are
  -- proper; the check after this one names the others. The game gives the weights as written only when each is a number, none is
  -- negative, and those of the pairs it may give add up to 1. It may give a pair that is on the list of allowed pairs (without a
  -- list: any), not banned by the breed and not in "neverBorn" (isMintable in genotypeGenerationService.mjs). Pairs are compared
  -- as allelePairKey does. It gives the name of a pair as it stands, so a pair with weight must be two halves that the game
  -- reads. The ruled genes hold their exact values by now; the check after this one reads their bans.
  -- One small query for each gene, not one for all of them: Postgres would expect that one to be so large that it compiles it
  -- first (JIT), which takes seconds and saves nothing.
  FOR "judged" IN
    SELECT "target"."name", "target"."ruled" -> 'alleleWeights' AS "ruledWeights",
      "breeds"."breedGeneticProfile" -> 'allowedAlleles' AS "allowedAlleles",
      "breeds"."breedGeneticProfile" -> 'alleleWeights' AS "alleleWeights",
      "breeds"."breedGeneticProfile" -> 'disallowedCombinations' AS "bans"
    FROM jsonb_each("targets") AS "target" ("name", "ruled")
    JOIN "breeds" ON "breeds"."name" = "target"."name"
    WHERE jsonb_typeof("breeds"."breedGeneticProfile" -> 'allowedAlleles') = 'object'
      AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'alleleWeights') = 'object'
      AND "breeds"."breedGeneticProfile" -> 'allowedAlleles' <> '{}'
      AND "breeds"."breedGeneticProfile" -> 'alleleWeights' <> '{}'
  LOOP
    FOR "geneName" IN
      SELECT jsonb_object_keys("judged"."allowedAlleles" || "judged"."alleleWeights")
      UNION
      SELECT jsonb_array_elements_text("alwaysGiven")
    LOOP
      CONTINUE WHEN "judged"."ruledWeights" ? "geneName";
      "pairs" := "judged"."allowedAlleles" -> "geneName";
      "weights" := "judged"."alleleWeights" -> "geneName";
      "hasList" := coalesce(jsonb_typeof("pairs") = 'array' AND "pairs" <> '[]', false);
      SELECT CASE
        WHEN jsonb_typeof("weights") IS DISTINCT FROM 'object' OR "weights" = '{}' THEN ' has no weights in alleleWeights'
        WHEN NOT ("judged"."allowedAlleles" ? "geneName" OR "alwaysGiven" ? "geneName")
          OR "summed"."lowest" < 0 OR "summed"."isMisread" OR coalesce("summed"."total", 0) NOT BETWEEN 0.999 AND 1.001
          THEN ' has weights that the game cannot use'
        WHEN NOT "judged"."allowedAlleles" ? "geneName" THEN ' is one that every horse gets'
      END
      INTO "geneFault"
      FROM (
        SELECT min("pair"."lowest") AS "lowest", bool_or("pair"."isMisread") AS "isMisread",
          sum("pair"."weight") FILTER (WHERE NOT "pair"."isBanned" AND ("pair"."isAllowed" OR NOT "hasList")) AS "total"
        FROM (
          SELECT min("entry"."weight") AS "lowest", sum("entry"."weight") AS "weight",
            bool_or("entry"."weight" > 0 AND CASE
              WHEN cardinality("read"."halves") <> 2 THEN true
              WHEN "readable" ? "geneName"
                THEN NOT ("readable" -> "geneName" ?& "read"."halves")
                  OR "entry"."name" IS NOT DISTINCT FROM "misreadOrder" -> "geneName"
              -- What JavaScript calls white space, as legacyTokenPattern in appearanceGenome.mjs refuses it.
              ELSE '' = ANY ("read"."halves") OR "entry"."name" #>> '{}'
                ~ '[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]'
            END) AS "isMisread",
            bool_or("entry"."source" = 'allowed') AS "isAllowed", bool_or("entry"."source" = 'banned') AS "isBanned"
          FROM (
            SELECT 'given' AS "source", to_jsonb("given"."pair") AS "name",
              CASE WHEN jsonb_typeof("given"."weight") = 'number'
                THEN ("given"."weight" #>> '{}')::numeric ELSE -1 END AS "weight"
            FROM jsonb_each(CASE WHEN jsonb_typeof("weights") = 'object' THEN "weights" ELSE '{}' END)
              AS "given" ("pair", "weight")
            UNION ALL
            SELECT 'allowed', "listed"."name", NULL
            FROM jsonb_array_elements(CASE WHEN "hasList" THEN "pairs" ELSE '[]' END) AS "listed" ("name")
            UNION ALL
            SELECT 'banned', "listed"."name", NULL
            FROM jsonb_array_elements(
              coalesce("neverBorn" -> "geneName", '[]') || CASE WHEN jsonb_typeof("judged"."bans" -> "geneName") = 'array'
                THEN "judged"."bans" -> "geneName" ELSE '[]' END
            ) AS "listed" ("name")
          ) AS "entry"
          CROSS JOIN LATERAL (
            SELECT string_to_array(
              CASE WHEN jsonb_typeof("entry"."name") = 'string' AND "entry"."name" <> '""'
                THEN "entry"."name" #>> '{}' ELSE 'n' END, '/'
            ) AS "halves"
          ) AS "read"
          GROUP BY CASE
            WHEN cardinality("read"."halves") <> 2 THEN "read"."halves" || "read"."halves"
            WHEN "read"."halves"[1] COLLATE "C" > "read"."halves"[2] COLLATE "C"
              THEN ARRAY["read"."halves"[2], "read"."halves"[1]]
            ELSE "read"."halves"
          END
        ) AS "pair"
      ) AS "summed";
      IF "geneFault" IS NOT NULL THEN
        "geneFaults" := jsonb_set(
          "geneFaults", ARRAY["judged"."name"],
          coalesce("geneFaults" -> "judged"."name", '[]') || to_jsonb(
            CASE WHEN "judged"."allowedAlleles" ? "geneName"
              THEN 'a gene in allowedAlleles' ELSE 'a gene missing from allowedAlleles' END || "geneFault"
          )
        );
      END IF;
    END LOOP;
  END LOOP;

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
      END, (
        -- What the walk above found; NULL when nothing is wrong.
        SELECT string_agg(DISTINCT "found"."text", ', ')
        FROM jsonb_array_elements_text("geneFaults" -> "target"."name") AS "found" ("text")
      ), CASE
        -- The game reads the bans with buildDisallowedMap in allelePairRules.mjs, and this reads them alike: only a list counts,
        -- the halves of a pair may stand either way round, one half alone stands for both, and what is no text is n/n.
        WHEN EXISTS (
          SELECT 1
          FROM jsonb_each("target"."ruled" -> 'alleleWeights') AS "gene" ("place", "weights")
          CROSS JOIN jsonb_each_text("gene"."weights") AS "given" ("pair", "weight")
          CROSS JOIN jsonb_array_elements(
            CASE WHEN jsonb_typeof("breeds"."breedGeneticProfile" -> 'disallowedCombinations' -> "gene"."place") = 'array'
              THEN "breeds"."breedGeneticProfile" -> 'disallowedCombinations' -> "gene"."place" ELSE '[]' END
          ) AS "ban" ("stored")
          CROSS JOIN LATERAL (
            SELECT CASE WHEN jsonb_typeof("ban"."stored") = 'string' AND "ban"."stored" <> '""'
              THEN "ban"."stored" #>> '{}' ELSE 'n' END AS "text"
          ) AS "read"
          WHERE "given"."weight"::numeric > 0
            AND CASE WHEN cardinality(string_to_array("read"."text", '/')) = 2
              THEN "given"."pair" IN (
                "read"."text", split_part("read"."text", '/', 2) || '/' || split_part("read"."text", '/', 1)
              )
              ELSE "given"."pair" = "read"."text" || '/' || "read"."text"
            END
        )
          THEN 'disallowedCombinations forbids a pair that the ruled weights give'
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
    RAISE EXCEPTION 'Stored breeds differ from their seed files. %. To repair: %(1) in backend, node seed/syncBreedGeneticProfiles.mjs --apply --insert-missing; (2) in packages/database, npx prisma migrate resolve --rolled-back 20261229120000_breed_white_patterns_part_three; (3) deploy again. If it stops again for a breed that no longer has a file in backend/data/breeds, repeat (2) with --applied instead of --rolled-back, then (3).',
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
