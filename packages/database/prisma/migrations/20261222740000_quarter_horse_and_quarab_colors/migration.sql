-- Equoria-0r2eu (Q-DESK-969 A, Q-DESK-682 B, Q-DESK-612/760). American Quarter Horse: one 5-point base step (Extension e/e
-- 0.45 -> 0.50: chestnut up, black down; Agouti a/a 0.45 -> 0.395), Silver, W10, W22, SW2, SW3 and SW6 added at 0.005 each,
-- unsupported W4 removed, Frame 0.03 -> 0.005, bay-black tendency mean 549 -> 548, Silver shade sets added.
-- Quarab, same migration (Q-DESK-946 C: it carries what the Quarter Horse and the Arabian carry): the same genes added at 0.005,
-- W4 removed, the same Silver shade sets.
-- Seeds: backend/data/breeds/American Quarter Horse.txt and Quarab.txt. Data only, name-scoped and idempotent: it sets absolute
-- values for these keys, so it is safe to run again. Existing horses keep their stored genes and coats: no horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Z_Silver":["n/n","Z/n"],"W_DominantWhite":["w/w","W10/w","W22/w","W20/w","W20/W20"],"SW_SplashWhite":["n/n","SW1/n","SW1/SW1","SW2/n","SW3/n","SW6/n"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"E_Extension":{"e/e":0.5,"E/e":0.364,"E/E":0.136},"A_Agouti":{"a/a":0.395,"A/a":0.308,"A/A":0.1408,"A/At":0.0704,"At/At":0.0088,"At/a":0.077},"O_FrameOvero":{"n/n":0.995,"O/n":0.005},"Z_Silver":{"n/n":0.995,"Z/n":0.005},"W_DominantWhite":{"w/w":0.987,"W10/w":0.005,"W22/w":0.005,"W20/w":0.003},"SW_SplashWhite":{"n/n":0.955,"SW1/n":0.03,"SW2/n":0.005,"SW3/n":0.005,"SW6/n":0.005}}'::jsonb,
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
WHERE "name" = 'American Quarter Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';

UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Z_Silver":["n/n","Z/n"],"W_DominantWhite":["w/w","W10/w","W22/w","W20/w","W20/W20","W3/w"],"SW_SplashWhite":["n/n","SW1/n","SW1/SW1","SW2/n","SW3/n","SW6/n"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Z_Silver":{"n/n":0.995,"Z/n":0.005},"W_DominantWhite":{"w/w":0.98,"W3/w":0.005,"W10/w":0.005,"W22/w":0.005,"W20/w":0.005,"W20/W20":0},"SW_SplashWhite":{"n/n":0.98,"SW1/n":0.005,"SW2/n":0.005,"SW3/n":0.005,"SW6/n":0.005,"SW1/SW1":0}}'::jsonb,
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{"Silver Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5},"Silver Grulla":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Silver Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Silver Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Ivory Champagne":{"ice":0.5,"peachy":0.5}}'::jsonb
)
WHERE "name" = 'Quarab'
  AND jsonb_typeof("breedGeneticProfile") = 'object';

COMMIT;
