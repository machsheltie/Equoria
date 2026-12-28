-- Equoria-nmnbp (owner ruling Q-DESK-1207 B): one gene leaves the breed that had it (Q-DESK-760: no pure-breed evidence) and
-- comes to two others, extremely rarely. The approved crossbreed of one of them follows its two parents (Q-DESK-946 C).
-- Data only; no schema change. No horse row is touched, so a living horse keeps its genes and its look. In the breed that
-- loses the gene, new horses never get it and a foal of a carrier is written without it.
-- The values equal the seed files in backend/data/breeds. A row that already holds them is skipped, so running it again
-- changes nothing.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = "breeds"."breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || jsonb_build_object('BR1_Brindle1', "target"."pairs"),
  'alleleWeights',
  ("breeds"."breedGeneticProfile" -> 'alleleWeights') || jsonb_build_object('BR1_Brindle1', "target"."weights")
)
FROM (VALUES
  ('Noriker horse', '["n/n"]'::jsonb, '{"n/n":1}'::jsonb),
  ('American Quarter Horse', '["n/n","br1/n"]'::jsonb, '{"n/n":0.995,"br1/n":0.005}'::jsonb),
  ('American Paint Horse', '["n/n","br1/n"]'::jsonb, '{"n/n":0.995,"br1/n":0.005}'::jsonb),
  ('Quarab', '["n/n","br1/n"]'::jsonb, '{"n/n":0.995,"br1/n":0.005}'::jsonb)
) AS "target" ("name", "pairs", "weights")
WHERE "breeds"."name" = "target"."name"
  AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND (
    "breeds"."breedGeneticProfile" #> '{allowedAlleles,BR1_Brindle1}' IS DISTINCT FROM "target"."pairs"
    OR "breeds"."breedGeneticProfile" #> '{alleleWeights,BR1_Brindle1}' IS DISTINCT FROM "target"."weights"
  );

COMMIT;
