-- Equoria-emkrd (Q-DESK-681 A). American Warmblood, per Dot's color audit: the AWSSR registry lists a Classic Champagne
-- sporthorse (Cloud 9's I Woke Up Like This, AWSSR #2023040) and AWSSR-registered offspring of a one-copy Champagne sire.
-- Champagne is known only from one or a few registered horses, so it becomes a very rare roll, about 1 in 200 founders:
-- one copy (Ch/n 0.005), never a double copy. Champagne-family shade sets (copied from the American Saddlebred
-- precedent) are added so every new named color has a portrait set. No Leopard Complex, Camarillo White change, other
-- allele or breed-wide percentage is inferred. Data only and idempotent: it sets absolute values for these keys, so it is
-- safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Ch_Champagne":["n/n","Ch/n"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Ch_Champagne":{"n/n":0.995,"Ch/n":0.005}}'::jsonb,
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{"Gold Champagne":{"pale":0.333,"golden":0.333,"dark":0.333},"Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Gold Cream Champagne":{"pale":0.333,"golden":0.333,"burnished":0.333},"Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Ivory Champagne":{"ice":0.5,"peachy":0.5},"Silver Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Silver Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Silver Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Ivory Champagne":{"ice":0.5,"peachy":0.5}}'::jsonb
)
WHERE "name" = 'American Warmblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
