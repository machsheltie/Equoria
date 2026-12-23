-- Breed color batch 1 (Equoria-25hex, Equoria-rpdov, Equoria-x5irg, Equoria-xs9v1, Equoria-swxqo, Equoria-a44iv).
-- Data only; no schema change.
--
-- Rulings: Hackney Pony sabino, owner 2026-12-22; genes known from registered or lab-tested horses are rare
-- (Q-DESK-681 A, Q-DESK-969 A); colors and patterns with no pure-breed evidence come out (Q-DESK-760); Skyros
-- markings and pangare take one small step (Q-DESK-682 B, Q-DESK-783 A). Values are generated from
-- backend/data/breeds. No horses row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "means", "shades", "markings", "modifiers") AS (VALUES
  ('Hackney Pony', '{"SB1_Sabino1":["n/n","SB1/n"]}', '{"SB1_Sabino1":{"n/n":0.995,"SB1/n":0.005}}', '{}', '{}', '{}', '{}'),
  ('Shetland pony', '{"Cr_Cream":["n/n","n/Cr","Cr/Cr"],"W_DominantWhite":["w/w","W20/w"],"O_FrameOvero":["n/n","O/n"],"SB1_Sabino1":["n/n","SB1/n"],"SW_SplashWhite":["n/n","SW1/n"]}', '{"Cr_Cream":{"n/n":0.849,"n/Cr":0.146,"Cr/Cr":0.005},"W_DominantWhite":{"w/w":0.995,"W20/w":0.005},"O_FrameOvero":{"n/n":0.995,"O/n":0.005},"SB1_Sabino1":{"n/n":0.995,"SB1/n":0.005},"SW_SplashWhite":{"n/n":0.995,"SW1/n":0.005}}', '{}', '{}', '{}', '{"rabicano":0}'),
  ('Skyros Pony', '{}', '{}', '{"pangare":{"value":416,"status":"derived"}}', '{}', '{"face":{"none":0.6,"star":0.2,"strip":0.07,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.2}', '{"pangare":0.2,"rabicano":0}'),
  ('Pony Of The Americas', '{"Z_Silver":["n/n","Z/n"],"W_DominantWhite":["w/w","W20/w"]}', '{"Z_Silver":{"n/n":0.995,"Z/n":0.005},"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}', '{}', '{"Silver Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Dapple Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Smoky Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Smoky Cream":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Dunskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal Brown Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{"rabicano":0}'),
  ('Racking', '{"Ch_Champagne":["n/n","Ch/n"],"SW_SplashWhite":["n/n"]}', '{"Ch_Champagne":{"n/n":0.995,"Ch/n":0.005},"SW_SplashWhite":{"n/n":1}}', '{}', '{"Gold Champagne Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Gold Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Gold Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Gold Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Ivory Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Ivory Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Champagne Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Champagne Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Classic Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Amber Champagne Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Amber Champagne":{"light":0.3,"standard":0.7},"Amber Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Amber Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Sable Champagne Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Sable Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Sable Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Sable Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Amber Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Amber Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{"rabicano":0}'),
  ('Tennessee Walking Horse', '{"Z_Silver":["n/n","Z/n"],"W_DominantWhite":["w/w","W20/w"],"O_FrameOvero":["n/n","O/n"],"SW_SplashWhite":["n/n"]}', '{"Z_Silver":{"n/n":0.995,"Z/n":0.005},"W_DominantWhite":{"w/w":0.995,"W20/w":0.005},"O_FrameOvero":{"n/n":0.995,"O/n":0.005},"SW_SplashWhite":{"n/n":1}}', '{}', '{"Silver Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Classic Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Blue Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Classic Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Dapple Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Classic Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Smoky Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Classic Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Smoky Cream":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Ivory Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Ivory Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Amber Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Bay Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Amber Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Dunskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Amber Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Amber Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal Brown Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Sable Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Sable Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Sable Cream Dun Champagne":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Sable Cream Champagne":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{"rabicano":0}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || src."allowed"::jsonb,
      'alleleWeights', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || src."weights"::jsonb,
      'appearanceTendencyMeans', COALESCE(b."breedGeneticProfile" -> 'appearanceTendencyMeans', '{}'::jsonb) || src."means"::jsonb,
      'shadeBias', COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) || src."shades"::jsonb,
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
