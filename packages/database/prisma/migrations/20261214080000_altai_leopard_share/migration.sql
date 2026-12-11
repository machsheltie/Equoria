-- Equoria-skfch: Altai leopard-pattern share calibrated to the field evidence (Dot's color audit,
-- owner-requested correction). Data only; no schema change.
--
-- Old contract: LP_LeopardComplex lp/lp 0.55, LP/lp 0.35, LP/LP 0.10 (45 per cent carry LP, about 40
-- per cent show a leopard-family name once Gray masks some). New contract: lp/lp 0.85, LP/lp 0.13,
-- LP/LP 0.02 (15 per cent carry LP, about 13 per cent show a leopard-family name). All other
-- loci, shades and ratings are untouched. The statement changes only the Altai row and only that
-- one locus, so running it again changes nothing.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{alleleWeights,LP_LeopardComplex}',
  '{"lp/lp":0.85,"LP/lp":0.13,"LP/LP":0.02}'::jsonb
)
WHERE b."name" = 'Altai'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND b."breedGeneticProfile" -> 'alleleWeights' -> 'LP_LeopardComplex'
      IS DISTINCT FROM '{"lp/lp":0.85,"LP/lp":0.13,"LP/LP":0.02}'::jsonb;

COMMIT;
