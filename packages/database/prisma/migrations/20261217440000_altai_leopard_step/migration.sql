-- Equoria-skfch: Altai leopard pattern, one fixed 5-point step (Q-DESK-682 B), from Dot's color audit.
-- Data only; no schema change.
--
-- Old contract: LP_LeopardComplex lp/lp 0.55, LP/lp 0.35, LP/LP 0.10 (about 40 of 100 horses show a
-- leopard-family name once Gray masks some). New contract: lp/lp 0.6, LP/lp 0.3111, LP/LP 0.0889
-- (about 35.6 of 100). The research shows leopard is too common, so the share moves down by one step of
-- at most 5 points: the lp/lp genotype moves exactly 5 points and the visible leopard share 4.45
-- (0.89 x 0.05 x 100, where 0.89 is the share that is not Gray). The one-copy to two-copy ratio stays
-- about 3.5 to 1. It is not set to a quoted figure. All other loci, shades and ratings are untouched.
-- The statement changes only the Altai row and only that locus, so running it again changes nothing.
-- Existing horses keep their coats.

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{alleleWeights,LP_LeopardComplex}',
  '{"lp/lp":0.6,"LP/lp":0.3111,"LP/LP":0.0889}'::jsonb
)
WHERE b."name" = 'Altai'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND b."breedGeneticProfile" -> 'alleleWeights' -> 'LP_LeopardComplex'
      IS DISTINCT FROM '{"lp/lp":0.6,"LP/lp":0.3111,"LP/LP":0.0889}'::jsonb;

