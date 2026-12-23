-- Breed color batch 9 (Equoria-2b6fq). Data only; no schema change.
--
-- Rulings: every move is one small step, receiving colors included (Q-DESK-682 B, Q-DESK-692 A); one of these breeds has no
-- pure-breed evidence for black, so no new horse of it is black (Q-DESK-760). Values equal backend/data/breeds. No horses
-- row is touched, and a row that already holds the target is skipped.

BEGIN;

WITH src("name", "allowed", "weights", "means") AS (VALUES
  ('Breton horse', '{}', '{"E_Extension":{"e/e":0.625,"E/e":0.2667,"E/E":0.1083},"Rn_Roan":{"rn/rn":0.775,"Rn/rn":0.225}}', '{}'),
  ('Bosnian Mountain Horse', '{}', '{"E_Extension":{"e/e":0.05,"E/e":0.5364,"E/E":0.4136},"A_Agouti":{"a/a":0.4,"A/a":0.3054,"A/A":0.1358,"A/At":0.0686,"At/At":0.0086,"At/a":0.0771,"A+/A":0.0014,"A+/a":0.0031}}', '{"bayBlackDistribution":{"value":546,"status":"derived"}}'),
  ('Boulonnais', '{}', '{"E_Extension":{"e/e":0.4,"E/e":0.3428,"E/E":0.2572},"A_Agouti":{"a/a":0.475,"A/a":0.2772,"A/A":0.1109,"A/At":0.056,"At/At":0.007,"At/a":0.07,"A+/A":0.0011,"A+/a":0.0028}}', '{"bayBlackDistribution":{"value":548,"status":"derived"}}'),
  ('Burguete horse', '{"A_Agouti":["A/a","A/A","A/At","At/At","At/a","A+/A+","A+/a","A+/A","A+/At"]}', '{"A_Agouti":{"A/a":0.4454,"A/A":0.2772,"A/At":0.14,"At/At":0.0175,"At/a":0.1125,"A+/A":0.0028,"A+/a":0.0046}}', '{"bayBlackDistribution":{"value":531,"status":"derived"}}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'allowedAlleles', (b."breedGeneticProfile" -> 'allowedAlleles') || src."allowed"::jsonb,
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb,
      'appearanceTendencyMeans', COALESCE(b."breedGeneticProfile" -> 'appearanceTendencyMeans', '{}'::jsonb) || src."means"::jsonb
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
