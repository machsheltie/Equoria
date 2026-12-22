-- Equoria-r7v45 (Q-DESK-969 A, Q-DESK-682 B, Q-DESK-612/760). American Paint Horse: one 5-point base step (Extension e/e
-- 0.45 -> 0.50: chestnut up, black down; Agouti a/a 0.45 -> 0.395), Sabino 1 one 5-point step down (0.35 -> 0.30), Silver, W22,
-- SW3, SW5 and SW6 added at 0.005 each, unsupported W4 removed, bay-black tendency mean 549 -> 548, Silver shade sets added.
-- Seed: backend/data/breeds/American Paint Horse.txt. Data only, name-scoped and idempotent: it sets absolute values for these
-- keys, so it is safe to run again. Existing horses keep their stored genes and coats: no horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Z_Silver":["n/n","Z/n"],"W_DominantWhite":["w/w","W10/w","W22/w","W20/w","W20/W20"],"SW_SplashWhite":["n/n","SW1/n","SW1/SW1","SW2/n","SW2/SW2","SW3/n","SW5/n","SW6/n"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"E_Extension":{"e/e":0.5,"E/e":0.364,"E/E":0.136},"A_Agouti":{"a/a":0.395,"A/a":0.308,"A/A":0.1408,"A/At":0.0704,"At/At":0.0088,"At/a":0.077},"SB1_Sabino1":{"n/n":0.7,"SB1/n":0.3},"Z_Silver":{"n/n":0.995,"Z/n":0.005},"W_DominantWhite":{"w/w":0.987,"W10/w":0.004,"W22/w":0.005,"W20/w":0.004},"SW_SplashWhite":{"n/n":0.835,"SW1/n":0.1,"SW2/n":0.05,"SW3/n":0.005,"SW5/n":0.005,"SW6/n":0.005}}'::jsonb,
  'appearanceTendencyMeans',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END || '{"bayBlackDistribution":{"value":548,"status":"derived"}}'::jsonb,
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{"Silver Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5},"Silver Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Silver Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Silver Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Ivory Champagne":{"ice":0.5,"peachy":0.5}}'::jsonb
)
WHERE "name" = 'American Paint Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';

COMMIT;
