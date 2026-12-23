-- Breed color batch 7a (Equoria-r4itc, Equoria-6rvlc, Equoria-efu4n, Equoria-70csq, Equoria-0x7zy). Data only; no
-- schema change.
--
-- Rulings: every move is one small step, receiving colors included (Q-DESK-682 B, 692 A); rabicano has no pure-breed
-- evidence and comes out (Q-DESK-760). Values equal backend/data/breeds. No horses row is touched, and a row that
-- already holds the target is skipped.

BEGIN;

WITH src("name", "weights", "means", "modifiers") AS (VALUES
  ('Breton horse', '{"E_Extension":{"e/e":0.58,"E/e":0.2987,"E/E":0.1213},"Rn_Roan":{"rn/rn":0.75,"Rn/rn":0.25}}', '{}', '{"rabicano":0}'),
  ('Bosnian Mountain Horse', '{"E_Extension":{"e/e":0.1,"E/e":0.5082,"E/E":0.3918},"A_Agouti":{"a/a":0.386,"A/a":0.3125,"A/A":0.139,"A/At":0.0702,"At/At":0.0088,"At/a":0.0789,"A+/A":0.0014,"A+/a":0.0032}}', '{"bayBlackDistribution":{"value":545,"status":"derived"}}', '{"rabicano":0}'),
  ('Boulonnais', '{"E_Extension":{"e/e":0.35,"E/e":0.3714,"E/E":0.2786},"A_Agouti":{"a/a":0.5153,"A/a":0.2559,"A/A":0.1024,"A/At":0.0517,"At/At":0.0065,"At/a":0.0646,"A+/A":0.001,"A+/a":0.0026}}', '{"bayBlackDistribution":{"value":549,"status":"derived"}}', '{"rabicano":0}'),
  ('Budyonny', '{"E_Extension":{"e/e":0.6,"E/e":0.28,"E/E":0.12},"A_Agouti":{"a/a":0.125,"A/a":0.4158,"A/A":0.2218,"A/At":0.112,"At/At":0.014,"At/a":0.105,"A+/A":0.0022,"A+/a":0.0042}}', '{"bayBlackDistribution":{"value":537,"status":"derived"}}', '{"rabicano":0}'),
  ('Black Forest Horse', '{"E_Extension":{"e/e":0.9,"E/e":0.08,"E/E":0.02}}', '{}', '{"rabicano":0}')
),
target AS (
  SELECT
    b."id",
    b."breedGeneticProfile" || jsonb_build_object(
      'alleleWeights', (b."breedGeneticProfile" -> 'alleleWeights') || src."weights"::jsonb,
      'appearanceTendencyMeans', COALESCE(b."breedGeneticProfile" -> 'appearanceTendencyMeans', '{}'::jsonb) || src."means"::jsonb,
      'booleanModifiersPrevalence', COALESCE(b."breedGeneticProfile" -> 'booleanModifiersPrevalence', '{}'::jsonb) || src."modifiers"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
