-- Saddlebred, Morgan and Adaev founders can now have the colors the owner listed (Stacey, chat 2026-12-15):
--   - American Saddlebred: Honey Bay, Standard Chestnut, Isabella Palomino, Copper Buckskin (new shades), and
--     Wild Buckskin, Wild Perlino, Wild Amber Champagne, Wild Amber Cream Champagne (wild bay allele A+).
--   - Morgan USA: Wild Buckskin and Wild Perlino (wild bay allele A+).
--   - Adaev: Honey, Copper, Blood and Wild Bay, Golden and Standard Chestnut, Classic, Chocolate and Isabella
--     Palomino, Copper Buckskin (new shades), and Wild Buckskin and Wild Perlino (A+). Pearl, champagne and silver
--     stay out of the Adaev (owner's choice), so Black Pearl Roan, Classic Champagne Roan and Silver Bay Roan do not
--     roll.
-- A+ comes at the Abyssinian's rates (A+/A+ 0.0020, A+/A 0.0120, A+/a 0.0323); each breed's other Agouti weights
-- are scaled by 0.9537 (4 decimals, the rounding remainder on a/a). Every shade of a changed color family is
-- equally likely (owner's choice). The derived bayBlackDistribution mean is recomputed from the new Agouti weights
-- with the q438 rule, as for the Abyssinian (Equoria-8tm3u).
-- Data only, no schema change. Idempotent: whole keys are set to absolute values, so a second run changes nothing.
-- Existing horses keep their coats; only the breed profile used for new horses changes. A row with no profile
-- object, or a database without the breed, is left alone (seeding then reads backend/data/breeds/<breed>.txt).

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(jsonb_set(jsonb_set(jsonb_set(b."breedGeneticProfile", '{allowedAlleles,A_Agouti}', '["a/a","A/a","A/A","A/At","At/At","At/a","A+/A+","A+/A","A+/a"]'::jsonb), '{alleleWeights,A_Agouti}', '{"a/a":0.2556,"A/a":0.3529,"A/A":0.2098,"A/At":0.0343,"At/At":0.0095,"At/a":0.0916,"A+/A+":0.002,"A+/A":0.012,"A+/a":0.0323}'::jsonb), '{appearanceTendencyMeans,bayBlackDistribution}', '{"value":512,"status":"derived"}'::jsonb), '{shadeBias}', COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) || '{"Bay":{"light":0.143,"standard":0.143,"dark":0.143,"blood":0.143,"copper":0.143,"wild":0.143,"honey":0.143},"Chestnut":{"light":0.2,"medium":0.2,"dark":0.2,"golden":0.2,"standard":0.2},"Palomino":{"light":0.167,"golden":0.167,"classic":0.167,"dark":0.167,"chocolate":0.167,"isabella":0.167},"Buckskin":{"cream":0.25,"golden":0.25,"burnished":0.25,"copper":0.25}}'::jsonb)
WHERE b."name" = 'American Saddlebred'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object';

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(jsonb_set(jsonb_set(b."breedGeneticProfile", '{allowedAlleles,A_Agouti}', '["a/a","A/a","A/A","A/At","At/At","At/a","A+/A+","A+/A","A+/a"]'::jsonb), '{alleleWeights,A_Agouti}', '{"a/a":0.2794,"A/a":0.391,"A/A":0.1364,"A/At":0.0582,"At/At":0.0057,"At/a":0.083,"A+/A+":0.002,"A+/A":0.012,"A+/a":0.0323}'::jsonb), '{appearanceTendencyMeans,bayBlackDistribution}', '{"value":516,"status":"derived"}'::jsonb)
WHERE b."name" = 'Morgan USA'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object';

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(jsonb_set(jsonb_set(jsonb_set(b."breedGeneticProfile", '{allowedAlleles,A_Agouti}', '["a/a","A/a","A/A","A/At","At/At","At/a","A+/A+","A+/A","A+/a"]'::jsonb), '{alleleWeights,A_Agouti}', '{"a/a":0.2385,"A/a":0.3433,"A/A":0.1831,"A/At":0.0916,"At/At":0.0114,"At/a":0.0858,"A+/A+":0.002,"A+/A":0.012,"A+/a":0.0323}'::jsonb), '{appearanceTendencyMeans,bayBlackDistribution}', '{"value":522,"status":"derived"}'::jsonb), '{shadeBias}', COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) || '{"Bay":{"light":0.143,"standard":0.143,"dark":0.143,"honey":0.143,"copper":0.143,"blood":0.143,"wild":0.143},"Chestnut":{"light":0.2,"medium":0.2,"dark":0.2,"golden":0.2,"standard":0.2},"Palomino":{"pale":0.167,"golden":0.167,"copper":0.167,"classic":0.167,"chocolate":0.167,"isabella":0.167},"Buckskin":{"cream":0.25,"golden":0.25,"burnished":0.25,"copper":0.25}}'::jsonb)
WHERE b."name" = 'Adaev'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object';

COMMIT;
