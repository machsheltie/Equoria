-- Equoria-c18kq (Q-DESK-681 A). Kentucky Mountain Saddle, per Dot's color audit: Cook et al. 2008 (PLoS Genetics, Table 2) found one
-- Kentucky Mountain horse heterozygous for the causal SLC36A1 Champagne variant, and the International Champagne Horse Registry lists
-- two more (Touch of Honey #0194, Sherry's Sophie Delight #0655). Champagne is known only from a few registered horses, so it
-- becomes a very rare roll, about 1 in 200 founders: one copy (Ch/n 0.005), never a double copy. The 16 Champagne-family shade
-- sets (copied from the American Warmblood seed) are added so every new named color has a portrait set. No other allele, weight,
-- body spotting or white marking is changed. Data only, name-scoped and idempotent: it sets absolute values for these keys, so
-- it is safe to run again. Existing horses keep their coats. Seed: backend/data/breeds/Kentucky Mountain Saddle.txt.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  ("breedGeneticProfile" -> 'allowedAlleles') || '{"Ch_Champagne":["n/n","Ch/n"]}'::jsonb,
  'alleleWeights',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"Ch_Champagne":{"n/n":0.995,"Ch/n":0.005}}'::jsonb,
  'shadeBias',
  ("breedGeneticProfile" -> 'shadeBias') || '{"Gold Champagne":{"light":0.333,"standard":0.333,"dark":0.333},"Amber Champagne":{"light":0.333,"standard":0.666},"Classic Champagne":{"light":0.333,"standard":0.333,"dark":0.333},"Gold Cream Champagne":{"light":0.333,"standard":0.333,"dark":0.333},"Amber Cream Champagne":{"light":0.333,"standard":0.333,"dark":0.333},"Classic Cream Champagne":{"light":0.333,"standard":0.333,"dark":0.333},"Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Ivory Champagne":{"ice":0.5,"peachy":0.5},"Silver Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Silver Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Silver Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Ivory Champagne":{"ice":0.5,"peachy":0.5}}'::jsonb
)
WHERE "name" = 'Kentucky Mountain Saddle'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object';

COMMIT;
