-- Equoria-ml2mc: American Saddlebreds carry silver, and the colors that had no shade set get one. Data only;
-- no schema change.
--
-- Owner rulings 2026-12-10 (chat) and 2026-12-14 (Q-DESK-644, Q-DESK-645 A, Stacey's color genetics delegation):
--   - Z_Silver: founders carry silver (Z/n) at 0.5 per cent, hidden carriers on chestnut counted (weight applies
--     whatever the base); Z/Z is not allowed. allowedAlleles Z_Silver ["n/n","Z/n"], alleleWeights n/n 0.995, Z/n 0.005.
--   - shadeBias gains: Seal Buckskin like Buckskin, Seal Perlino like Perlino, Sable Champagne like Classic Champagne,
--     Sable Cream Champagne like Amber Cream Champagne, Ivory Champagne like Cremello, and a set for each silver color
--     the breed can now roll (the other breeds' Silver Bay, Silver Black and Silver Buckskin sets; the closest match
--     for the rest).
-- The breed's Agouti weights are untouched, so its derived appearance tendency means do not change.
--
-- Existing horses keep their color, shade and portrait: only the breed profile, used for new horses, changes.
-- Guarded: a row that already holds the target is skipped, a row with no profile object is untouched, and a database
-- with no such breed row is left alone (seeding then reads backend/data/breeds/American Saddlebred.txt).


UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      b."breedGeneticProfile",
      '{allowedAlleles,Z_Silver}',
      '["n/n","Z/n"]'::jsonb
    ),
    '{alleleWeights,Z_Silver}',
    '{"n/n": 0.995, "Z/n": 0.005}'::jsonb
  ),
  '{shadeBias}',
  b."breedGeneticProfile" -> 'shadeBias' || '{"Seal Buckskin":{"cream":0.333,"golden":0.333,"burnished":0.333},"Seal Perlino":{"cream":0.5,"peachy":0.5},"Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Ivory Champagne":{"ice":0.5,"peachy":0.5},"Silver Bay":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Black":{"steel":0.5,"rich black":0.5},"Silver Buckskin":{"frosted":0.333,"golden":0.333,"burnished":0.333},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5},"Silver Perlino":{"cream":0.5,"peachy":0.5},"Silver Smoky Cream":{"light cream":0.5,"dark cream":0.5},"Silver Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Silver Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Silver Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Ivory Champagne":{"ice":0.5,"peachy":0.5}}'::jsonb
)
WHERE b."name" = 'American Saddlebred'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,Z_Silver}' IS DISTINCT FROM '["n/n","Z/n"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,Z_Silver}' IS DISTINCT FROM '{"n/n": 0.995, "Z/n": 0.005}'::jsonb
    OR (b."breedGeneticProfile" -> 'shadeBias') @> '{"Seal Buckskin":{"cream":0.333,"golden":0.333,"burnished":0.333},"Seal Perlino":{"cream":0.5,"peachy":0.5},"Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Ivory Champagne":{"ice":0.5,"peachy":0.5},"Silver Bay":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Black":{"steel":0.5,"rich black":0.5},"Silver Buckskin":{"frosted":0.333,"golden":0.333,"burnished":0.333},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5},"Silver Perlino":{"cream":0.5,"peachy":0.5},"Silver Smoky Cream":{"light cream":0.5,"dark cream":0.5},"Silver Amber Champagne":{"light":0.333,"medium":0.333,"deep":0.333},"Silver Classic Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Sable Champagne":{"faded":0.333,"standard":0.333,"rich":0.333},"Silver Amber Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Classic Cream Champagne":{"light":0.333,"silver":0.333,"charcoal":0.333},"Silver Sable Cream Champagne":{"light":0.333,"rich":0.333,"dark":0.333},"Silver Ivory Champagne":{"ice":0.5,"peachy":0.5}}'::jsonb IS NOT TRUE
  );

