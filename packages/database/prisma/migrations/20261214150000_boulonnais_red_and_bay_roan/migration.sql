-- Equoria-z5q0t: Boulonnais gains Red Roan and Bay Roan (Dot's color audit, owner-requested
-- correction; research evidence: IFCE/Syndicat breed standard accepts Grey, Chestnut, Red Roan,
-- Bay Roan and Bay through Black; Pinto is refused). Data only; no schema change.
--
-- Roan (Rn/rn) is allowed and weighted 0.10 of the horses that are not gray, so about 3.5 percent
-- of the breed, with Grey still predominant (65 percent) and Pinto still off. The roan shows as
-- Bay Roan on bay, Red Roan on chestnut, and Blue Roan on black (the engine names roan by its
-- base coat). Only the Rn_Roan entries of allowedAlleles and alleleWeights change; every other
-- key of the profile, and every other locus, is left as it is. Existing horses keep their color;
-- only the breed profile, used for new horses, changes. No horses row is touched.
--
-- The guard skips a row that already holds the target, so running it again changes nothing.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(b."breedGeneticProfile", '{allowedAlleles,Rn_Roan}', '["rn/rn","Rn/rn"]'::jsonb),
  '{alleleWeights,Rn_Roan}', '{"rn/rn":0.9,"Rn/rn":0.1}'::jsonb
)
WHERE b."name" = 'Boulonnais'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,Rn_Roan}' IS DISTINCT FROM '["rn/rn","Rn/rn"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,Rn_Roan}' IS DISTINCT FROM '{"rn/rn":0.9,"Rn/rn":0.1}'::jsonb
  );

COMMIT;
