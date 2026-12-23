-- Breed color batch 4 (Equoria-7ffk9, Equoria-tt8bz, Equoria-fxaht, Equoria-mkas3, Equoria-gkjln, Equoria-gxyf1).
-- Data only; no schema change.
--
-- Rulings: genes and patterns with no pure-breed evidence come out (Q-DESK-760); a pattern takes one small step toward
-- the research (Q-DESK-682 B); genes known from registered or lab-tested horses are rare (Q-DESK-681 A,
-- Q-DESK-969 A). Rabicano waits where Q-DESK-1091 is open. Values are generated from backend/data/breeds. No horses
-- row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "means", "shades", "markings", "modifiers", "dropShades") AS (VALUES
  ('American Warmblood', '{"W_DominantWhite":["w/w","W20/w","W20/W20","W22/w"]}', '{"W_DominantWhite":{"w/w":0.992,"W20/w":0.004,"W22/w":0.004}}', '{}', '{}', '{}', '{}', ARRAY[]::text[]),
  ('Zangersheide', '{"Cr_Cream":["n/n","n/Cr"],"SB1_Sabino1":["n/n"]}', '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"SB1_Sabino1":{"n/n":1}}', '{}', '{"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Seal Buckskin":{"light":0.25,"standard":0.25,"dark":0.25,"sealskin":0.25},"Smoky Black":{"standard":1},"Smoky Cream":{"standard":0.5,"dark":0.5},"Cremello":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Perlino":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{"rabicano":0}', ARRAY[]::text[]),
  ('Spotted Saddle horse', '{"Ch_Champagne":["n/n","Ch/n"]}', '{"Ch_Champagne":{"n/n":0.995,"Ch/n":0.005}}', '{}', '{"Amber Champagne":{"light":0.3,"standard":0.7},"Gold Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Sable Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Ivory Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Gold Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Amber Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Sable Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Amber Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Amber Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{}', ARRAY[]::text[]),
  ('Selale', '{"TO_Tobiano":["to/to"]}', '{"TO_Tobiano":{"to/to":1},"SB1_Sabino1":{"n/n":0.97,"SB1/n":0.03}}', '{}', '{}', '{}', '{"rabicano":0}', ARRAY[]::text[]),
  ('Westphalian horse', '{"TO_Tobiano":["to/to","TO/to"]}', '{"TO_Tobiano":{"to/to":0.995,"TO/to":0.005}}', '{}', '{}', '{}', '{}', ARRAY[]::text[]),
  ('Zaniskari', '{}', '{}', '{}', '{}', '{}', '{"rabicano":0}', ARRAY[]::text[])
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || src."allowed"::jsonb,
      'alleleWeights', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || src."weights"::jsonb,
      'appearanceTendencyMeans', COALESCE(b."breedGeneticProfile" -> 'appearanceTendencyMeans', '{}'::jsonb) || src."means"::jsonb,
      'shadeBias', (COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) - src."dropShades") || src."shades"::jsonb,
      'markingBias', COALESCE(b."breedGeneticProfile" -> 'markingBias', '{}'::jsonb) || src."markings"::jsonb,
      'booleanModifiersPrevalence', COALESCE(b."breedGeneticProfile" -> 'booleanModifiersPrevalence', '{}'::jsonb) || src."modifiers"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
    AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
