-- Equoria-sf6xb: correct the Andravida's colors per Dot's color audit. Data only; no schema change.
--
-- Adds the documented Red Roan route (Rn/rn, shown as Bay, Red or Blue Roan on whatever base the horse
-- carries; 5 percent of the whole breed, a game default and never shown to players). Gray, the base
-- colors, shades and markings are unchanged. The two keys written below are the Rn_Roan entries of
-- backend/data/breeds/Andravida.txt.
--
-- A narrow jsonb_set on those two keys of one name-scoped row, so the seal-brown change (A_Agouti pairs,
-- Seal Brown shades, bayBlackDistribution) is never overwritten, and running it again sets the same
-- values and changes nothing else. No horses row is touched.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
      jsonb_set("breedGeneticProfile", '{allowedAlleles,Rn_Roan}', '["rn/rn","Rn/rn"]'::jsonb),
      '{alleleWeights,Rn_Roan}',
      '{"rn/rn":0.9375,"Rn/rn":0.0625}'::jsonb
    )
WHERE "name" = 'Andravida'
  AND jsonb_typeof("breedGeneticProfile") = 'object';

COMMIT;
