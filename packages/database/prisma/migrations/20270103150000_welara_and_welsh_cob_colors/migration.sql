-- Equoria-fyw3w with Equoria-6d9vi, Equoria-dklvd and Equoria-iv7um (owner rulings Q-DESK-813, Q-DESK-969 A and
-- chat-1230-no-foal-only-colors): new Welaras can also have genes of their two parent breeds, and two Creams, so no color of the
-- breed comes in foals only. New Welsh Cobs of Section D keep Dun, more rarely, and every pair they may have.
-- Data only; no schema change. Horses keep their genes and coats: no horse row is touched.
-- The values equal the seed files in backend/data/breeds. Each gene and each shade table named here gets its whole new value;
-- every other key of a profile stays. A row that already holds the values is skipped, so a second run writes nothing. A breed
-- that is not in the table yet comes with the seed load, with the right values. If a section of a row that the change needs is
-- missing, empty or not an object, the migration stops, names every such breed and writes nothing.
-- One statement, so it applies whole or not at all.

DO $$
DECLARE
  "targets" CONSTANT jsonb := jsonb_build_object(
    'Welara', '{
      "allowedAlleles": {
        "Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
        "D_Dun": ["nd2/nd2", "nd1/nd2", "nd1/nd1", "D/nd1"],
        "Z_Silver": ["n/n", "Z/n"],
        "W_DominantWhite": ["w/w", "W3/w", "W20/w", "W20/W20"]
      },
      "alleleWeights": {
        "Cr_Cream": {"n/n": 0.882, "n/Cr": 0.1143, "Cr/Cr": 0.0037},
        "D_Dun": {"nd2/nd2": 0.745, "nd1/nd2": 0.15, "nd1/nd1": 0.1, "D/nd1": 0.005},
        "Z_Silver": {"n/n": 0.995, "Z/n": 0.005},
        "W_DominantWhite": {"w/w": 0.99, "W3/w": 0.005, "W20/w": 0.004, "W20/W20": 0.001}
      },
      "shadeBias": {
        "Bay Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Bay Dun Roan": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Dunskin": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Perlino Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Seal Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Seal Brown Dunskin": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Red Dun Roan": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Dunalino": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Cremello Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Grulla Roan": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Smoky Grulla": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Smoky Cream Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Black": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Blue Roan": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Grulla": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Smoky Black": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Dapple Grulla": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Smoky Cream": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Bay": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Bay Roan": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Bay Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Buckskin": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Dunskin": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Perlino": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Silver Seal Brown Dun": {"light": 0.3, "standard": 0.4, "dark": 0.3},
        "Red Dun": {"light": 0.4, "standard": 0.3, "dark": 0.3},
        "Grulla": {"light": 0.2, "standard": 0.2, "mouse": 0.2, "slate": 0.2, "dark": 0.2},
        "Silver Seal": {"light": 0.333, "standard": 0.333, "dark": 0.333},
        "Dominant White": {"white": 1}
      }
    }'::jsonb,
    'Welsh Cob Section D', '{
      "allowedAlleles": {"D_Dun": ["D/nd1", "nd1/nd1", "nd1/nd2", "nd2/nd2"]},
      "alleleWeights": {"D_Dun": {"D/nd1": 0.005, "nd1/nd1": 0.1, "nd1/nd2": 0.15, "nd2/nd2": 0.745}}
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
