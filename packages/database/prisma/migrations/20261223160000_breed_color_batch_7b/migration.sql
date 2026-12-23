-- Breed color batch 7b (Equoria-o6ofc, Equoria-dt6j5, Equoria-0pjm9). Data only; no schema change.
--
-- Rulings: every move is one small step, receiving colors included (Q-DESK-682 B); rabicano, and the cream and roan of
-- one of these breeds, have no pure-breed evidence and come out (Q-DESK-760). Values equal backend/data/breeds. No
-- horses row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "means", "shades", "modifiers", "dropShades") AS (VALUES
  ('Burguete horse', '{}', '{"A_Agouti":{"a/a":0.1,"A/a":0.4009,"A/A":0.2495,"A/At":0.126,"At/At":0.0157,"At/a":0.1013,"A+/A":0.0025,"A+/a":0.0041}}', '{"bayBlackDistribution":{"value":535,"status":"derived"}}', '{}', '{"rabicano":0}', ARRAY[]::text[]),
  ('Burmese Horse', '{"Cr_Cream":["n/n"],"Rn_Roan":["rn/rn"]}', '{"Cr_Cream":{"n/n":1},"Rn_Roan":{"rn/rn":1}}', '{}', '{}', '{"rabicano":0}', ARRAY['Palomino', 'Buckskin', 'Smoky Black', 'Seal Buckskin', 'Cremello', 'Smoky Cream', 'Perlino', 'Seal Perlino', 'Wild Buckskin', 'Wild Perlino', 'Red Roan', 'Blue Roan', 'Bay Roan', 'Seal Brown Roan', 'Palomino Roan', 'Buckskin Roan', 'Perlino Roan']::text[]),
  ('Bhutia Horse', '{}', '{"A_Agouti":{"a/a":0.2,"A/a":0.3802,"A/A":0.2028,"A/At":0.1024,"At/At":0.0128,"At/a":0.096,"A+/A":0.002,"A+/a":0.0038}}', '{"bayBlackDistribution":{"value":539,"status":"derived"}}', '{}', '{"rabicano":0}', ARRAY[]::text[])
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', (b."breedGeneticProfile" -> 'allowedAlleles') || src."allowed"::jsonb,
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb,
      'appearanceTendencyMeans', COALESCE(b."breedGeneticProfile" -> 'appearanceTendencyMeans', '{}'::jsonb) || src."means"::jsonb,
      'shadeBias', (COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) - src."dropShades") || src."shades"::jsonb,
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
