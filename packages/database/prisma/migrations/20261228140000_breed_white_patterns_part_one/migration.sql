-- Equoria-0nmvf (owner rulings Q-DESK-969 A and Q-DESK-681 A): white pattern genes that studied or registered pure-breed horses
-- carry come to 20 breeds, each gene on about 1 in 200 new horses and always in one copy.
-- Data only; no schema change. No horse row is touched, so a living horse keeps its genes and its look.
-- The values equal the seed files in backend/data/breeds. Only the genes named in a row are written. A row that already holds
-- them is skipped, so running it again changes nothing.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = "breeds"."breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles', ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || "target"."pairs",
  'alleleWeights', ("breeds"."breedGeneticProfile" -> 'alleleWeights') || "target"."weights"
)
FROM (VALUES
  ('Adaev', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('American Miniature Horse', '{"W_DominantWhite":["w/w","W13/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.9825,"W13/w":0.0125,"W20/w":0.005}}'::jsonb),
  ('Andalusian', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Appaloosa', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Chincoteague pony', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Connemara pony', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Dutch Warmblood', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Freiberger', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Gypsy horse', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Kazakh Horse', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Knabstrupper', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Kustanai', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Kyrgyz Horse', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Lusitano', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Menorquín horse', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('New Altai', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Oldenburger', '{"W_DominantWhite":["w/w","W20/w","W22/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.99,"W20/w":0.005,"W22/w":0.005}}'::jsonb),
  ('Percheron', '{"W_DominantWhite":["w/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb),
  ('Selle Français', '{"W_DominantWhite":["w/w","W20/w"],"TO_Tobiano":["to/to","TO/to"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005},"TO_Tobiano":{"to/to":0.995,"TO/to":0.005}}'::jsonb),
  ('Thoroughbred', '{"W_DominantWhite":["w/w","W3/w","W20/w"]}'::jsonb,
    '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb)
) AS "target" ("name", "pairs", "weights")
WHERE "breeds"."name" = "target"."name"
  AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breeds"."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND (
    ("breeds"."breedGeneticProfile" -> 'allowedAlleles') || "target"."pairs"
      IS DISTINCT FROM ("breeds"."breedGeneticProfile" -> 'allowedAlleles')
    OR ("breeds"."breedGeneticProfile" -> 'alleleWeights') || "target"."weights"
      IS DISTINCT FROM ("breeds"."breedGeneticProfile" -> 'alleleWeights')
  );

COMMIT;
