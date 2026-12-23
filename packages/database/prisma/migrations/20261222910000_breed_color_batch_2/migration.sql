-- Breed color batch 2 (Equoria-5npvh, Equoria-drutd, Equoria-mf18a, Equoria-60j2b, Equoria-dd3o3, Equoria-tk0zq).
-- Data only; no schema change.
--
-- Rulings: colors and patterns with no pure-breed evidence come out (Q-DESK-760); shares take one small step toward
-- the research (Q-DESK-682 B); genes known from registered or lab-tested horses are rare (Q-DESK-681 A,
-- Q-DESK-969 A, and the precedent of Q-DESK-781 A and 785 A); white markings the standard calls small take one step
-- down (Q-DESK-783 A). Values are generated from backend/data/breeds. No horses row is touched, and a row that
-- already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "means", "shades", "markings", "modifiers", "dropShades") AS (VALUES
  ('South German Coldblood', '{"Rn_Roan":["rn/rn"]}', '{"A_Agouti":{"a/a":0.22,"A/a":0.4198,"A/A":0.1584,"A/At":0.08,"At/At":0.01,"At/a":0.106,"A+/A":0.0016,"A+/a":0.0042},"Rn_Roan":{"rn/rn":1},"LP_LeopardComplex":{"lp/lp":0.99,"LP/lp":0.01}}', '{"bayBlackDistribution":{"value":541,"status":"derived"},"flaxen":{"value":485,"status":"derived"}}', '{}', '{}', '{"flaxen":0.44,"rabicano":0}', ARRAY['Red Roan', 'Blue Roan', 'Bay Roan', 'Seal Brown Roan']),
  ('Standardbred', '{"Cr_Cream":["n/n","n/Cr"],"W_DominantWhite":["w/w","W20/w"]}', '{"E_Extension":{"e/e":0.15,"E/e":0.45,"E/E":0.4},"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}', '{}', '{"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Seal Buckskin":{"light":0.25,"standard":0.25,"dark":0.25,"sealskin":0.25},"Smoky Black":{"standard":1},"Smoky Cream":{"standard":0.5,"dark":0.5},"Cremello":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Palomino Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Buckskin Roan":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino Roan":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{"rabicano":0}', ARRAY[]::text[]),
  ('Ukrainian Riding', '{}', '{"A_Agouti":{"a/a":0.1334,"A/a":0.429,"A/A":0.2059,"A/At":0.104,"At/At":0.013,"At/a":0.1083,"A+/A":0.0021,"A+/a":0.0043}}', '{"bayBlackDistribution":{"value":537,"status":"derived"}}', '{}', '{}', '{"rabicano":0}', ARRAY[]::text[]),
  ('Wielkopolski', '{"Cr_Cream":["n/n","n/Cr"]}', '{"E_Extension":{"e/e":0.25,"E/e":0.482,"E/E":0.268},"A_Agouti":{"a/a":0.1867,"A/a":0.4025,"A/A":0.1932,"A/At":0.0976,"At/At":0.0122,"At/a":0.1017,"A+/A":0.002,"A+/a":0.0041},"Cr_Cream":{"n/n":0.995,"n/Cr":0.005}}', '{"bayBlackDistribution":{"value":539,"status":"derived"}}', '{"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Seal Buckskin":{"light":0.25,"standard":0.25,"dark":0.25,"sealskin":0.25},"Smoky Black":{"standard":1},"Smoky Cream":{"standard":0.5,"dark":0.5},"Cremello":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Perlino":{"light":0.3,"standard":0.4,"dark":0.3}}', '{}', '{"rabicano":0}', ARRAY[]::text[]),
  ('Spanish Trotter', '{}', '{"E_Extension":{"e/e":0.45,"E/e":0.418,"E/E":0.132},"A_Agouti":{"a/a":0.2728,"A/a":0.3703,"A/A":0.1645,"A/At":0.0831,"At/At":0.0104,"At/a":0.0935,"A+/A":0.0017,"A+/a":0.0037}}', '{"bayBlackDistribution":{"value":542,"status":"derived"}}', '{}', '{"face":{"none":0.4,"star":0.24,"strip":0.14,"blaze":0.1,"snip":0.12},"legsGeneralProbability":0.3}', '{}', ARRAY[]::text[]),
  ('Tuva horse', '{"Cr_Cream":["n/n","n/Cr"]}', '{"E_Extension":{"e/e":0.3,"E/e":0.42,"E/E":0.28},"A_Agouti":{"a/a":0.25,"A/a":0.396,"A/A":0.1584,"A/At":0.08,"At/At":0.01,"At/a":0.1,"A+/A":0.0016,"A+/a":0.004},"Cr_Cream":{"n/n":0.995,"n/Cr":0.005}}', '{"bayBlackDistribution":{"value":542,"status":"derived"}}', '{"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Seal Buckskin":{"light":0.25,"standard":0.25,"dark":0.25,"sealskin":0.25},"Smoky Black":{"standard":1},"Smoky Cream":{"standard":0.5,"dark":0.5},"Cremello":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Wild Perlino":{"light":0.3,"standard":0.4,"dark":0.3},"Dunalino":{"light":0.3,"standard":0.4,"dark":0.3},"Cremello Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Smoky Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Smoky Cream Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Dunskin":{"light":0.3,"standard":0.4,"dark":0.3},"Perlino Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Seal Brown Dunskin":{"light":0.3,"standard":0.4,"dark":0.3}}', '{"face":{"none":0.6,"star":0.17,"strip":0.12,"blaze":0.04,"snip":0.07},"legsGeneralProbability":0.15}', '{"rabicano":0}', ARRAY[]::text[])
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
