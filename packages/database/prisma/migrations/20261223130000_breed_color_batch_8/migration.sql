-- Breed color batch 8 (Equoria-ohvry, Equoria-hu3w2, Equoria-39078, Equoria-tfe47).
-- Data only; no schema change.
--
-- Rulings (2026-12-23): mushroom and Snowdrop start now, each rare, and every new color rolls light, standard and dark
-- (Q-DESK-1089 B, Q-DESK-810); Wild Bay is rarer in two breeds (Q-DESK-1098, Q-DESK-1106 A). Values are generated from
-- backend/data/breeds. No stored horse is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "shades") AS (VALUES
  ('Shetland pony', '{"MFSD12_Mushroom":["N/N","M/N"]}', '{"MFSD12_Mushroom":{"N/N":0.995,"M/N":0.005}}', '{"Mushroom Red Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Chestnut":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Red Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Palomino":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Black":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Smoky Black":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Bay Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Mushroom Seal Brown":{"light":0.3,"standard":0.4,"dark":0.3}}'),
  ('Gypsy horse', '{"Sdp_Snowdrop":["n/n","sdp/n","sdp/sdp"]}', '{"Sdp_Snowdrop":{"n/n":0.995,"sdp/sdp":0.005}}', '{"Snowdrop Chestnut":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Wild Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Seal":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Black":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Palomino":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Wild Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Seal Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Snowdrop Smoky Black":{"light":0.3,"standard":0.4,"dark":0.3}}'),
  ('Morgan', '{}', '{}', '{"Bay":{"light":0.1,"standard":0.2501,"dark":0.2,"blood":0.2,"copper":0.1,"honey":0.1,"wild":0.0499}}'),
  ('American Saddlebred', '{}', '{}', '{"Bay":{"light":0.1584,"standard":0.1584,"dark":0.1584,"blood":0.1584,"copper":0.1584,"wild":0.0496,"honey":0.1584}}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', (b."breedGeneticProfile" -> 'allowedAlleles') || src."allowed"::jsonb,
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb,
      'shadeBias', (b."breedGeneticProfile" -> 'shadeBias') || src."shades"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
